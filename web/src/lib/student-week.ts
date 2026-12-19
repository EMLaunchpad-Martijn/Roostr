// Het weekrooster van één leerling met begeleiding of stage: het rooster van de klas met pictogrammen, op de uren
// van kine, logopedie of zorg de begeleiding in de plaats van de les die de leerling dan mist, en op de stagedagen
// de stage. Voor het buitengewoon onderwijs, waar een leerling zijn eigen week vaak in beeld nodig heeft. De
// leerling staat er alleen met initialen; van de stageplaats alleen de naam en de gemeente.
import { awayAt, sameStudent, type CareItem, type CarePlan, type CareSlot, type StudentAway } from "./care";
import { classWeek, type ClassWeekCell } from "./class-day";
import type { PictoChoices } from "./pictos";
import type { SchoolData } from "./school-schema";
import { stageWhen, studentStages, type StagePlan } from "./stages";
import type { Lesson, Placement } from "./types";

/** Welke leerling: via een begeleiding of via een stage. */
export type StudentRef = { item: string } | { stage: string } | { away: string };

export type StudentStage = { id: string; place: string; town: string; when: string };

export type StudentWeek = {
  label: string;
  classId: string;
  className: string;
  // Wie deze leerling begeleidt (begeleiding of stage): die mag het weekrooster zien.
  staffIds: string[];
  stages: StudentStage[];
  // Welke lessen de leerling per week mist door begeleiding buiten de klas.
  missed: MissedSubject[];
  cells: ClassWeekCell[][][];
};

/** Het weekrooster van een leerling, of null als die begeleiding of stage niet (meer) bestaat. */
export function studentWeek(
  data: SchoolData,
  placements: Placement[],
  plan: CarePlan,
  ref: StudentRef,
  week: "A" | "B" | null,
  choices: PictoChoices | null,
  stage?: { plan: StagePlan; today: string },
): StudentWeek | null {
  const known = (c: string) => data.classes.some((k) => k.id === c);
  let label: string;
  let classId: string | undefined;
  let classIds: string[];
  if ("item" in ref) {
    const item = plan.items.find((i) => i.id === ref.item);
    if (!item) return null;
    label = item.label;
    classId = item.classIds.find(known);
    // Bij een groepje uit meer klassen: alle begeleiding met dezelfde naam in een van die klassen.
    classIds = item.classIds;
  } else if ("away" in ref) {
    // Een leerling die op vaste uren niet op school is, ook zonder begeleiding of stage.
    const away = (plan.away ?? []).find((a) => a.id === ref.away);
    if (!away) return null;
    label = away.label;
    classId = known(away.classId) ? away.classId : undefined;
    classIds = [away.classId];
  } else {
    const placement = stage?.plan.placements.find((p) => p.id === ref.stage);
    if (!placement) return null;
    label = placement.label;
    classId = known(placement.classId) ? placement.classId : undefined;
    classIds = [placement.classId];
  }
  if (!classId) return null;
  const cells = classWeek(data, placements, classId, week, choices);
  const items = plan.items.filter((i) => sameStudent(i, { label, classIds }));
  const staff = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "";
  const closed = new Set(data.grid.closed.map((s) => `${s.day}-${s.period}`));

  // Eerst de stage: op een stagedag is de leerling er niet, dus ook de begeleiding van die dag gaat niet door.
  const stages = studentStages(data, stage?.plan ?? null, label, [classId], stage?.today ?? "");
  for (const [day, p] of stages.byDay) {
    cells[day]?.forEach((cell, period) => {
      if (closed.has(`${day}-${period}`)) return;
      for (const c of cell) c.missed = true;
      cell.unshift({ subject: "Stage", picto: "stage", teacher: p.place, room: p.town, stage: true });
    });
  }
  // Vaste uren waarop de leerling niet op school is (bv. deeltijds of vroeger naar huis).
  const student = { label, classIds: [classId] };
  for (const a of (plan.away ?? []).filter((x) => sameStudent({ label: x.label, classIds: [x.classId] }, student))) {
    for (const s of a.slots) {
      const cell = cells[s.day]?.[s.period];
      if (!cell || stages.byDay.has(s.day) || closed.has(`${s.day}-${s.period}`)) continue;
      for (const c of cell) c.missed = true;
      cell.unshift({ subject: "Niet op school", picto: "vrij", teacher: "", room: "" });
    }
  }
  for (const slot of plan.slots) {
    const own = items.find((i) => i.id === slot.itemId);
    const cell = cells[slot.day]?.[slot.period];
    if (!own || !cell || stages.byDay.has(slot.day) || awayAt(plan, student, slot)) continue;
    // In de klas: de leerling volgt de les, de begeleider komt erbij.
    if (own.inClass) {
      cell.push({ subject: "Begeleiding in de klas", picto: "zorg", teacher: staff(own.staffId), room: "", care: true });
      continue;
    }
    for (const c of cell) c.missed = true;
    cell.unshift({ subject: "Begeleiding", picto: "zorg", teacher: staff(own.staffId), room: own.roomId ? (data.rooms.find((r) => r.id === own.roomId)?.name ?? "") : "", care: true });
  }
  const mentors = stages.own.flatMap((p) => (p.mentorId ? [p.mentorId] : []));
  return {
    label,
    classId,
    className: data.classes.find((c) => c.id === classId)?.name ?? "",
    staffIds: [...new Set([...items.map((i) => i.staffId), ...mentors])],
    stages: stages.own.map((p) => ({ id: p.id, place: p.place, town: p.town, when: stageWhen(p) })),
    missed: missedPerWeek(data, placements, items, plan.slots),
    cells,
  };
}

export type StudentSummary = {
  key: string;
  label: string;
  classIds: string[];
  care: CarePlan["items"];
  stages: StagePlan["placements"];
  // Vaste uren waarop de leerling niet op school is.
  away: StudentAway[];
};

/**
 * Elke leerling (of elk groepje) met begeleiding of een stage die nog niet voorbij is, één keer: dezelfde
 * initialen in dezelfde klas horen samen. Gesorteerd op klas en initialen. Voor het overzicht per leerling.
 */
export function studentSummaries(data: Pick<SchoolData, "classes" | "grid">, care: CarePlan, stages: StagePlan | null, today: string): StudentSummary[] {
  const norm = (s: string) => s.trim().toLowerCase();
  const out: StudentSummary[] = [];
  const find = (label: string, classIds: string[]) => out.find((s) => norm(s.label) === norm(label) && s.classIds.some((c) => classIds.includes(c)));
  for (const item of care.items) {
    const found = find(item.label, item.classIds);
    if (found) {
      found.care.push(item);
      for (const c of item.classIds) if (!found.classIds.includes(c)) found.classIds.push(c);
    } else out.push({ key: item.id, label: item.label, classIds: [...item.classIds], care: [item], stages: [], away: [] });
  }
  for (const p of stages?.placements ?? []) {
    if (p.end < today) continue;
    const found = find(p.label, [p.classId]);
    if (found) found.stages.push(p);
    else out.push({ key: p.id, label: p.label, classIds: [p.classId], care: [], stages: [p], away: [] });
  }
  for (const a of care.away ?? []) {
    const found = find(a.label, [a.classId]);
    if (found) found.away.push(a);
    else out.push({ key: a.id, label: a.label, classIds: [a.classId], care: [], stages: [], away: [a] });
  }
  const classOrder = new Map(data.classes.map((c, i) => [c.id, i]));
  const rank = (s: StudentSummary) => Math.min(...s.classIds.map((c) => classOrder.get(c) ?? Infinity));
  for (const s of out) s.stages.sort((a, b) => a.start.localeCompare(b.start));
  return out.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, "nl"));
}

export type MissedSubject = { subject: string; missed: number; total: number };

/**
 * Welke lessen een leerling per week mist door begeleiding buiten de klas: per vak hoeveel lesuren, en hoeveel
 * lesuren de klas van dat vak heeft. Een les in alleen de A- of de B-week telt voor een half uur. Begeleiding in
 * de klas telt niet mee (de leerling mist niets).
 */
export function missedPerWeek(data: Pick<SchoolData, "lessons">, placements: Placement[], items: CareItem[], slots: CareSlot[]): MissedSubject[] {
  const norm = (x: string) => x.trim().toLowerCase();
  const weight = (l: Lesson) => (l.week ? 0.5 : 1);
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const out = new Map<string, MissedSubject>();
  const classIds = [...new Set(items.flatMap((i) => i.classIds))];
  for (const slot of slots) {
    const item = items.find((i) => i.id === slot.itemId);
    if (!item || item.inClass) continue;
    const here = new Set<Lesson>();
    for (const p of placements) {
      const lesson = p.day === slot.day && p.period === slot.period ? lessons.get(p.lesson_id) : undefined;
      if (lesson && lesson.class_ids.some((c) => item.classIds.includes(c))) here.add(lesson);
    }
    for (const lesson of here) {
      const key = norm(lesson.subject);
      const current = out.get(key) ?? { subject: lesson.subject.trim(), missed: 0, total: 0 };
      current.missed += weight(lesson);
      out.set(key, current);
    }
  }
  for (const [key, entry] of out) {
    // Hoeveel lesuren per week de klas van dit vak heeft (bij een groepje: de klas met de meeste).
    entry.total = Math.max(
      0,
      ...classIds.map((c) => data.lessons.filter((l) => norm(l.subject) === key && l.class_ids.includes(c)).reduce((n, l) => n + l.hours * weight(l), 0)),
    );
  }
  return [...out.values()].sort((a, b) => b.missed - a.missed || a.subject.localeCompare(b.subject, "nl"));
}

const hours = (n: number) => n.toLocaleString("nl-BE", { maximumFractionDigits: 1 });

/** "PAV 2 van 4 uur" */
export const missedText = (m: MissedSubject) => (m.total > 0 ? `${m.subject} ${hours(m.missed)} van ${hours(m.total)} uur` : `${m.subject} ${hours(m.missed)} uur`);

/** De helft of meer van de lesuren van een vak: om op te letten. */
export const missesMuch = (m: MissedSubject) => m.total > 0 && m.missed * 2 >= m.total;
