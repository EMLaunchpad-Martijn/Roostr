// Het weekrooster van één leerling met begeleiding of stage: het rooster van de klas met pictogrammen, op de uren
// van kine, logopedie of zorg de begeleiding in de plaats van de les die de leerling dan mist, en op de stagedagen
// de stage. Voor het buitengewoon onderwijs, waar een leerling zijn eigen week vaak in beeld nodig heeft. De
// leerling staat er alleen met initialen; van de stageplaats alleen de naam en de gemeente.
import { sameStudent, type CarePlan } from "./care";
import { classWeek, type ClassWeekCell } from "./class-day";
import type { PictoChoices } from "./pictos";
import type { SchoolData } from "./school-schema";
import { stageWhen, studentStages, type StagePlan } from "./stages";
import type { Placement } from "./types";

/** Welke leerling: via een begeleiding of via een stage. */
export type StudentRef = { item: string } | { stage: string };

export type StudentStage = { id: string; place: string; town: string; when: string };

export type StudentWeek = {
  label: string;
  classId: string;
  className: string;
  // Wie deze leerling begeleidt (begeleiding of stage): die mag het weekrooster zien.
  staffIds: string[];
  stages: StudentStage[];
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
  for (const slot of plan.slots) {
    const own = items.find((i) => i.id === slot.itemId);
    const cell = cells[slot.day]?.[slot.period];
    if (!own || !cell || stages.byDay.has(slot.day)) continue;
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
    cells,
  };
}

export type StudentSummary = {
  key: string;
  label: string;
  classIds: string[];
  care: CarePlan["items"];
  stages: StagePlan["placements"];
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
    } else out.push({ key: item.id, label: item.label, classIds: [...item.classIds], care: [item], stages: [] });
  }
  for (const p of stages?.placements ?? []) {
    if (p.end < today) continue;
    const found = find(p.label, [p.classId]);
    if (found) found.stages.push(p);
    else out.push({ key: p.id, label: p.label, classIds: [p.classId], care: [], stages: [p] });
  }
  const classOrder = new Map(data.classes.map((c, i) => [c.id, i]));
  const rank = (s: StudentSummary) => Math.min(...s.classIds.map((c) => classOrder.get(c) ?? Infinity));
  for (const s of out) s.stages.sort((a, b) => a.start.localeCompare(b.start));
  return out.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, "nl"));
}
