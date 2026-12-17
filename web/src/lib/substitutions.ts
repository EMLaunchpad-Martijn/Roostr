// Vervangingen: een leerkracht is op een dag afwezig. Welke lessen vallen dan weg,
// wie kan ze overnemen, en wat is er beslist (een vervanger, opvang of de les vervalt)?
// Alles hier rekent op het gepubliceerde rooster en de gegevens van de school.
import { addDays, freeAt, freeDay, freeFor, holidaysOf, parseIsoDate, partOfPeriod } from "./holidays";
import type { SchoolData } from "./school-schema";
import type { DayPart, Lesson, Placement, Teacher } from "./types";
import { inWeek, usesWeeks, weekOfDate, type Week } from "./weeks";

export type SubstitutionKind = "vervanger" | "opvang" | "vervalt";

export const substitutionKindLabels: Record<SubstitutionKind, string> = {
  vervanger: "Vervanger",
  opvang: "Opvang of studie",
  vervalt: "Les valt weg",
};

/** Wat er beslist is voor één lesuur van een afwezige leerkracht. */
export type Substitution = {
  lessonId: string;
  period: number;
  kind: SubstitutionKind;
  // Wie de les overneemt (bij "vervanger"), of wie de opvang doet (mag leeg).
  substituteId: string | null;
  note: string;
};

/** Een leerkracht die op een dag (of een halve dag) afwezig is. */
export type Absence = {
  teacherId: string;
  // null: de hele dag.
  part: DayPart | null;
  note: string;
};

/** Alles wat voor één dag beslist is: wie afwezig is en wat er met hun lessen gebeurt. */
export type SubstitutionDay = { absences: Absence[]; substitutions: Substitution[] };

export const emptyDay = (): SubstitutionDay => ({ absences: [], substitutions: [] });

export const absencePartLabels: Record<"dag" | DayPart, string> = {
  dag: "de hele dag",
  voormiddag: "voormiddag",
  namiddag: "namiddag",
};

/** Is deze leerkracht op dit lesuur afwezig? */
export function absentAt(grid: Pick<SchoolData["grid"], "periods" | "lunch_after">, absences: Absence[], teacherId: string, period: number): boolean {
  return absences.some((a) => a.teacherId === teacherId && (a.part === null || a.part === partOfPeriod(grid, period)));
}

/** Een lesuur dat door een afwezigheid zonder leerkracht valt. */
export type AffectedLesson = {
  lesson: Lesson;
  day: number;
  period: number;
  roomId: string;
  // De afwezige leerkrachten van deze les.
  absent: string[];
  // Is er nog een andere volwassene bij de les (bv. de begeleider)?
  othersPresent: string[];
};

export type Candidate = {
  teacher: Teacher;
  score: number;
  // Waarom deze leerkracht een goede keuze is, in gewone taal.
  reasons: string[];
};

/** De kolom in de dagindeling voor deze datum (maandag = 0), of null in het weekend of buiten de lesdagen. */
export function dayIndexOf(grid: Pick<SchoolData["grid"], "days">, date: string): number | null {
  const d = parseIsoDate(date);
  if (!d) return null;
  const index = (d.getUTCDay() + 6) % 7;
  return index < grid.days.length ? index : null;
}

/** Week A of B op deze datum, of null als de school geen A- en B-weken heeft. */
export function weekOn(data: Pick<SchoolData, "grid" | "lessons">, date: string): Week | null {
  const d = parseIsoDate(date);
  if (!d || !usesWeeks(data)) return null;
  return weekOfDate(data.grid, d);
}

/** Is er op deze datum en dit lesuur les (geen vakantie, geen vrije halve dag, geen gesloten lesuur)? */
export function schoolOpen(data: Pick<SchoolData, "grid">, date: string, period: number): boolean {
  const d = parseIsoDate(date);
  const day = dayIndexOf(data.grid, date);
  if (!d || day === null) return false;
  if (data.grid.closed.some((s) => s.day === day && s.period === period)) return false;
  return !freeAt(holidaysOf(data.grid), d, partOfPeriod(data.grid, period));
}

/** Wat staat er op deze datum in het rooster: de lesuren van die weekdag, in de juiste week, zonder vrije uren (ook niet die van enkele klassen). */
export function lessonsOn(data: SchoolData, placements: Placement[], date: string): { lesson: Lesson; placement: Placement }[] {
  const day = dayIndexOf(data.grid, date);
  if (day === null) return [];
  const week = weekOn(data, date);
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const holidays = holidaysOf(data.grid);
  const d = parseIsoDate(date)!;
  const out: { lesson: Lesson; placement: Placement }[] = [];
  for (const p of placements) {
    if (p.day !== day) continue;
    const lesson = lessons.get(p.lesson_id);
    if (!lesson || !inWeek(lesson, week) || !schoolOpen(data, date, p.period)) continue;
    // Is de klas die dag op uitstap of stage, dan valt de les weg (en is de leerkracht vrij).
    if (freeFor(holidays, d, partOfPeriod(data.grid, p.period), lesson.class_ids)) continue;
    out.push({ lesson, placement: p });
  }
  return out.sort((a, b) => a.placement.period - b.placement.period);
}

/** De lesuren die door deze afwezigen geen (volledige) leerkracht meer hebben, in de volgorde van de dag. */
export function affectedLessons(data: SchoolData, placements: Placement[], date: string, absences: Absence[]): AffectedLesson[] {
  const away = (t: string, period: number) => absentAt(data.grid, absences, t, period);
  return lessonsOn(data, placements, date)
    .filter(({ lesson, placement }) => lesson.teacher_ids.some((t) => away(t, placement.period)))
    .map(({ lesson, placement }) => ({
      lesson,
      day: placement.day,
      period: placement.period,
      roomId: placement.room_id,
      absent: lesson.teacher_ids.filter((t) => away(t, placement.period)),
      othersPresent: lesson.teacher_ids.filter((t) => !away(t, placement.period)),
    }))
    .sort((a, b) => a.period - b.period || a.lesson.subject.localeCompare(b.lesson.subject, "nl"));
}

/**
 * Wie kan dit lesuur overnemen: aanwezig, niet zelf aan het lesgeven, niet onbeschikbaar en nog
 * geen andere vervanging op dat uur. Bovenaan wie de klas kent, het vak geeft of toch al op school
 * is met een springuur, en wie vandaag nog weinig vervangingen deed.
 */
export function candidatesFor(
  data: SchoolData,
  placements: Placement[],
  date: string,
  affected: Pick<AffectedLesson, "lesson" | "period">,
  absences: Absence[],
  decided: Substitution[],
): Candidate[] {
  const day = dayIndexOf(data.grid, date);
  if (day === null) return [];
  const today = lessonsOn(data, placements, date);
  const busyAt = new Set<string>();
  const periodsOf = new Map<string, number[]>();
  for (const { lesson, placement } of today) {
    for (const t of lesson.teacher_ids) {
      if (placement.period === affected.period) busyAt.add(t);
      periodsOf.set(t, [...(periodsOf.get(t) ?? []), placement.period]);
    }
  }
  // Een vervanging telt ook als bezet: niemand staat twee keer op hetzelfde uur.
  const subsToday = new Map<string, number>();
  for (const s of decided) {
    if (!s.substituteId) continue;
    subsToday.set(s.substituteId, (subsToday.get(s.substituteId) ?? 0) + 1);
    if (s.period === affected.period && s.lessonId !== affected.lesson.id) busyAt.add(s.substituteId);
  }
  const classIds = new Set(affected.lesson.class_ids);
  const subject = affected.lesson.subject.trim().toLowerCase();

  const out: Candidate[] = [];
  for (const teacher of data.teachers) {
    if (absentAt(data.grid, absences, teacher.id, affected.period)) continue;
    // Wie al bij deze les staat (de begeleider), kan de klas meteen overnemen.
    const alreadyThere = affected.lesson.teacher_ids.includes(teacher.id);
    if (!alreadyThere && (busyAt.has(teacher.id) || teacher.unavailable.some((s) => s.day === day && s.period === affected.period))) continue;
    const reasons: string[] = [];
    let score = 0;
    if (alreadyThere) {
      score += 6;
      reasons.push("staat al bij deze les");
    }
    const periods = periodsOf.get(teacher.id) ?? [];
    if (alreadyThere) {
      // Geen springuur of aanwezigheid meer nodig: die volwassene is er al.
    } else if (periods.length > 0) {
      const gap = periods.some((p) => p < affected.period) && periods.some((p) => p > affected.period);
      if (gap) {
        score += 4;
        reasons.push("heeft dan een springuur");
      } else {
        score += 2;
        reasons.push("is die dag op school");
      }
    } else {
      reasons.push("heeft die dag geen les");
    }
    const knowsClass = data.lessons.some((l) => l.teacher_ids.includes(teacher.id) && l.class_ids.some((c) => classIds.has(c)));
    if (knowsClass) {
      score += 3;
      reasons.push("kent de klas");
    }
    if (data.lessons.some((l) => l.teacher_ids.includes(teacher.id) && l.subject.trim().toLowerCase() === subject)) {
      score += 2;
      reasons.push("geeft dit vak");
    }
    if (teacher.wishes.some((w) => w.slot.day === day && w.slot.period === affected.period)) {
      score -= 2;
      reasons.push("liever niet op dit uur");
    }
    const already = subsToday.get(teacher.id) ?? 0;
    if (already > 0) {
      score -= 2 * already;
      reasons.push(already === 1 ? "doet vandaag al 1 vervanging" : `doet vandaag al ${already} vervangingen`);
    }
    out.push({ teacher, score, reasons });
  }
  return out.sort((a, b) => b.score - a.score || a.teacher.name.localeCompare(b.teacher.name, "nl"));
}

/** Een beslissing voor een lesuur dat niet (meer) door een afwezigheid geraakt wordt, valt weg. */
export function relevantSubstitutions(affected: AffectedLesson[], decided: Substitution[]): Substitution[] {
  const keys = new Set(affected.map((a) => `${a.lesson.id}@${a.period}`));
  return decided.filter((s) => keys.has(`${s.lessonId}@${s.period}`));
}

/** De volgende lesdag na (of vóór, met step -1) deze datum, vakanties en weekends overgeslagen. */
export function nextSchoolDay(data: Pick<SchoolData, "grid">, date: string, step: 1 | -1 = 1): string {
  const start = parseIsoDate(date);
  if (!start) return date;
  const holidays = holidaysOf(data.grid);
  let d = addDays(start, step);
  for (let i = 0; i < 400; i++) {
    const iso = d.toISOString().slice(0, 10);
    if (dayIndexOf(data.grid, iso) !== null && !freeDay(holidays, d)) return iso;
    d = addDays(d, step);
  }
  return date;
}

const MAX_NOTE = 200;

type Clean<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Leest wat de browser stuurt voor één dag en controleert het tegen de gegevens van de school.
 * Beslissingen voor lesuren die niet (meer) door een afwezigheid geraakt worden, vallen weg.
 */
export function cleanSubstitutionDay(data: SchoolData, input: unknown): Clean<SubstitutionDay> {
  if (!input || typeof input !== "object") return { ok: false, error: "De vervangingen konden niet gelezen worden." };
  const raw = input as Record<string, unknown>;
  const rawAbsences = Array.isArray(raw.absences) ? raw.absences : [];
  const rawSubs = Array.isArray(raw.substitutions) ? raw.substitutions : [];
  const teacherIds = new Set(data.teachers.map((t) => t.id));
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  const absences: Absence[] = [];
  for (const item of rawAbsences) {
    const a = (item ?? {}) as Record<string, unknown>;
    const teacherId = text(a.teacherId);
    if (!teacherIds.has(teacherId)) return { ok: false, error: "Een van de afwezige leerkrachten bestaat niet meer." };
    if (absences.some((x) => x.teacherId === teacherId)) continue;
    const part = a.part === "voormiddag" || a.part === "namiddag" ? a.part : null;
    const note = text(a.note);
    if (note.length > MAX_NOTE) return { ok: false, error: `Een opmerking is langer dan ${MAX_NOTE} tekens.` };
    absences.push({ teacherId, part, note });
  }

  const substitutions: Substitution[] = [];
  for (const item of rawSubs) {
    const r = (item ?? {}) as Record<string, unknown>;
    const s: Substitution = {
      lessonId: text(r.lessonId),
      period: typeof r.period === "number" ? r.period : -1,
      kind: r.kind as SubstitutionKind,
      substituteId: text(r.substituteId) || null,
      note: text(r.note),
    };
    const error = checkSubstitution(data, s);
    if (error) return { ok: false, error };
    if (substitutions.some((x) => x.lessonId === s.lessonId && x.period === s.period)) continue;
    // Opvang mag zonder naam; "les valt weg" heeft niemand nodig.
    substitutions.push(s.kind === "vervalt" ? { ...s, substituteId: null } : s);
  }
  return { ok: true, value: { absences, substitutions } };
}

/** Is dit een geldige keuze? Voor de server, vóór het bewaren. */
export function checkSubstitution(data: SchoolData, s: Substitution): string | null {
  if (!data.lessons.some((l) => l.id === s.lessonId)) return "Die les bestaat niet meer.";
  if (!Number.isInteger(s.period) || s.period < 0 || s.period >= data.grid.periods.length) return "Dat lesuur bestaat niet.";
  if (!Object.hasOwn(substitutionKindLabels, s.kind)) return "Kies een vervanger, opvang of dat de les wegvalt.";
  if (s.kind === "vervanger" && !s.substituteId) return "Kies wie de les overneemt.";
  if (s.substituteId && !data.teachers.some((t) => t.id === s.substituteId)) return "Die leerkracht bestaat niet meer.";
  if (s.note.length > MAX_NOTE) return `De opmerking is langer dan ${MAX_NOTE} tekens.`;
  return null;
}

/**
 * Twee vervangingen op hetzelfde uur voor dezelfde persoon, of een vervanger die zelf afwezig is
 * of op dat uur lesgeeft: dat zijn botsingen die de roostermaker moet zien.
 */
export function substitutionClashes(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay): Map<string, string> {
  const out = new Map<string, string>();
  const today = lessonsOn(data, placements, date);
  const name = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "Deze leerkracht";
  for (const s of day.substitutions) {
    const key = `${s.lessonId}@${s.period}`;
    if (!s.substituteId) continue;
    if (absentAt(data.grid, day.absences, s.substituteId, s.period)) {
      out.set(key, `${name(s.substituteId)} is zelf afwezig.`);
      continue;
    }
    const teaching = today.some(
      ({ lesson, placement }) => placement.period === s.period && lesson.id !== s.lessonId && lesson.teacher_ids.includes(s.substituteId!),
    );
    if (teaching) {
      out.set(key, `${name(s.substituteId)} geeft dan zelf les.`);
      continue;
    }
    const twice = day.substitutions.some((o) => o !== s && o.period === s.period && o.substituteId === s.substituteId);
    if (twice) out.set(key, `${name(s.substituteId)} staat dan al bij een andere les.`);
  }
  return out;
}

/** Een lesuur waar een gekoppelde leerkracht de komende dagen zelf bij betrokken is. */
export type MineItem = {
  date: string;
  lessonId: string;
  period: number;
  // Neemt de les over, is zelf afwezig, of staat mee in de klas (begeleider).
  role: "overnemen" | "afwezig" | "mee";
  kind: SubstitutionKind | null;
  substituteId: string | null;
  note: string;
};

/** Waar een leerkracht op deze dag zelf bij betrokken is: lessen die wegvallen of die hij of zij overneemt. */
export function substitutionsFor(teacherId: string, affected: AffectedLesson[], day: SubstitutionDay) {
  const decided = new Map(day.substitutions.map((s) => [`${s.lessonId}@${s.period}`, s]));
  return affected
    .map((a) => ({ affected: a, decision: decided.get(`${a.lesson.id}@${a.period}`) ?? null }))
    .filter(({ affected: a, decision }) => decision?.substituteId === teacherId || a.absent.includes(teacherId) || a.othersPresent.includes(teacherId));
}

/**
 * Vult elk lesuur zonder beslissing met de beste kandidaat, in de volgorde van de dag, zodat
 * niemand twee keer op hetzelfde uur staat. Een lesuur zonder kandidaat blijft open.
 */
export function suggestSubstitutions(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay): SubstitutionDay {
  const affected = affectedLessons(data, placements, date, day.absences);
  const decided = relevantSubstitutions(affected, day.substitutions);
  const out = [...decided];
  for (const a of affected) {
    if (out.some((s) => s.lessonId === a.lesson.id && s.period === a.period)) continue;
    const [best] = candidatesFor(data, placements, date, a, day.absences, out);
    if (best) out.push({ lessonId: a.lesson.id, period: a.period, kind: "vervanger", substituteId: best.teacher.id, note: "" });
  }
  return { absences: day.absences, substitutions: out };
}

/** Zet de bewaarde dagen om in wat één leerkracht zelf aanbelangt, dag per dag. */
export function mineFrom(data: SchoolData, placements: Placement[], teacherId: string, days: ({ date: string } & SubstitutionDay)[]): MineItem[] {
  const out: MineItem[] = [];
  for (const row of days) {
    const affected = affectedLessons(data, placements, row.date, row.absences);
    for (const { affected: a, decision } of substitutionsFor(teacherId, affected, row)) {
      out.push({
        date: row.date,
        lessonId: a.lesson.id,
        period: a.period,
        role: decision?.substituteId === teacherId ? "overnemen" : a.absent.includes(teacherId) ? "afwezig" : "mee",
        kind: decision?.kind ?? null,
        substituteId: decision?.substituteId ?? null,
        note: decision?.note ?? "",
      });
    }
  }
  return out;
}
