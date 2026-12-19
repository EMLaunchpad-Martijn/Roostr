// Vervangingen: een leerkracht is op een dag afwezig. Welke lessen vallen dan weg,
// wie kan ze overnemen, en wat is er beslist (een vervanger, opvang of de les vervalt)?
// Alles hier rekent op het gepubliceerde rooster en de gegevens van de school.
import { addDays, isoDate, freeAt, freeDay, freeFor, holidaysOf, parseIsoDate, partOfPeriod } from "./holidays";
import { carePlanOn, type CareItem, type CarePlan, type CareSlot } from "./care";
import { meetingBusy, standbyOn, type MeetingPlan } from "./meetings";
import { onStage, visitBusy, type StagePlan } from "./stages";
import {
  breakAfter,
  breakName,
  breakNeedsPeriod,
  breaksOf,
  dutyCandidates,
  END_OF_DAY,
  type BreakRef,
  type DutyCandidate,
  type DutyPlan,
  type DutyPost,
} from "./duties";
import { coverCandidates, type CoverCandidate, type GapCover } from "./gap-cover";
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
  // De leerkracht meldde dit zelf (via "Mijn dag"), niet de roostermaker.
  self?: boolean;
  // Opdrachten die de afwezige leerkracht klaarzet voor wie de les overneemt, per lesuur.
  tasks?: LessonTask[];
  // Een interim neemt (op deze dag) alle lessen en toezichten van deze leerkracht over.
  interimId?: string;
};

/** Een opdracht voor de vervanger bij één les van de afwezige: "werkbundel p. 12-14". */
export type LessonTask = { lessonId: string; period: number; text: string };

export const MAX_TASK = 500;
const MAX_TASKS = 30;

/** De opdracht die de afwezige leerkracht bij dit lesuur klaarzette, of "". */
export function taskFor(day: Pick<SubstitutionDay, "absences">, lessonId: string, period: number): string {
  for (const a of day.absences) {
    const t = a.tasks?.find((x) => x.lessonId === lessonId && x.period === period);
    if (t) return t.text;
  }
  return "";
}

/** Kijkt opdrachten na: alleen voor lessen die bestaan, niet te lang, lege weg. */
export function cleanTasks(data: Pick<SchoolData, "lessons">, input: unknown): Clean<LessonTask[]> {
  if (!Array.isArray(input)) return { ok: true, value: [] };
  const out: LessonTask[] = [];
  for (const item of input.slice(0, MAX_TASKS)) {
    const r = (item ?? {}) as Record<string, unknown>;
    const lessonId = typeof r.lessonId === "string" ? r.lessonId : "";
    const period = typeof r.period === "number" && Number.isInteger(r.period) ? r.period : -1;
    const text = typeof r.text === "string" ? r.text.trim() : "";
    if (!text || period < 0 || !data.lessons.some((l) => l.id === lessonId)) continue;
    if (text.length > MAX_TASK) return { ok: false, error: `Een opdracht is langer dan ${MAX_TASK} tekens.` };
    if (out.some((t) => t.lessonId === lessonId && t.period === period)) continue;
    out.push({ lessonId, period, text });
  }
  return { ok: true, value: out };
}

/** Alles wat voor één dag beslist is: wie afwezig is en wat er met hun lessen gebeurt. */
export type SubstitutionDay = {
  absences: Absence[];
  substitutions: Substitution[];
  duties?: DutySubstitution[];
  covers?: CoverSubstitution[];
  moves?: LessonMove[];
};

/**
 * Een les die alleen op deze dag op een ander lesuur staat: bv. het laatste lesuur van een klas
 * naar een uur dat wegvalt door een afwezige leerkracht, zodat de klas vroeger naar huis kan.
 * Met `roomId` in een ander lokaal (als het eigen lokaal dan bezet is).
 */
// `swap`: de les ruilt van uur met deze andere les (van dezelfde klas); de andere les heeft dan de omgekeerde verschuiving.
export type LessonMove = { lessonId: string; from: number; to: number; roomId?: string | null; swap?: string };

/**
 * De lesuren van het rooster met de verschoven lessen van deze dag op hun nieuwe plaats. Alleen de
 * weekdag van `date` verandert. Twee keer toepassen geeft hetzelfde: een les verschuift nooit naar een uur
 * waar een andere verschuiving van dezelfde les begint (zie cleanMoves).
 */
export function withMoves(data: Pick<SchoolData, "grid">, placements: Placement[], date: string, moves: LessonMove[] | undefined): Placement[] {
  if (!moves || moves.length === 0) return placements;
  const day = dayIndexOf(data.grid, date);
  if (day === null) return placements;
  return placements.map((p) => {
    if (p.day !== day) return p;
    const m = moves.find((x) => x.lessonId === p.lesson_id && x.from === p.period);
    if (!m) return p;
    return { ...p, period: m.to, room_id: m.roomId ?? p.room_id };
  });
}

/** Wie het toezicht van een afwezige overneemt op een pauze (null: er is niemand nodig). */
export type DutySubstitution = { postId: string; after: number; substituteId: string | null };

/** Wie de opvang van een klas op een springuur overneemt van een afwezige (null: er is niemand nodig). */
export type CoverSubstitution = { classId: string; period: number; substituteId: string | null };

export const emptyDay = (): SubstitutionDay => ({ absences: [], substitutions: [], duties: [], covers: [] });

export const absencePartLabels: Record<"dag" | DayPart, string> = {
  dag: "de hele dag",
  voormiddag: "voormiddag",
  namiddag: "namiddag",
};

/** Is deze leerkracht op dit lesuur afwezig? */
export function absentAt(grid: Pick<SchoolData["grid"], "periods" | "lunch_after">, absences: Pick<Absence, "teacherId" | "part">[], teacherId: string, period: number): boolean {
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
  earlier: ReadonlyMap<string, number> = new Map(),
  careBusy: ReadonlySet<string> = new Set(),
  // Wie op dat uur permanentie heeft ("personeelslid@lesuur"): die staat klaar en komt eerst.
  standby: ReadonlySet<string> = new Set(),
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
    if (!alreadyThere && (busyAt.has(teacher.id) || careBusy.has(`${teacher.id}@${affected.period}`) || teacher.unavailable.some((s) => s.day === day && s.period === affected.period))) continue;
    const reasons: string[] = [];
    let score = 0;
    if (alreadyThere) {
      score += 6;
      reasons.push("staat al bij deze les");
    }
    const periods = periodsOf.get(teacher.id) ?? [];
    if (alreadyThere) {
      // Geen springuur of aanwezigheid meer nodig: die volwassene is er al.
    } else if (standby.has(`${teacher.id}@${affected.period}`)) {
      score += 8;
      reasons.push("heeft permanentie");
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
    // Eerlijk over de weken heen: wie onlangs al veel overnam, zakt wat (hoogstens 4 punten).
    const recent = earlier.get(teacher.id) ?? 0;
    if (recent > 0) {
      score -= Math.min(RECENT_MAX_PENALTY, recent);
      reasons.push(recent === 1 ? `nam de voorbije ${RECENT_WEEKS} weken al 1 keer over` : `nam de voorbije ${RECENT_WEEKS} weken al ${recent} keer over`);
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
    const tasks = cleanTasks(data, a.tasks);
    if (!tasks.ok) return tasks;
    const interimId = text(a.interimId);
    absences.push({
      teacherId,
      part,
      note,
      ...(a.self === true ? { self: true } : {}),
      ...(tasks.value.length > 0 ? { tasks: tasks.value } : {}),
      ...(interimId && interimId !== teacherId && teacherIds.has(interimId) ? { interimId } : {}),
    });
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
  const rawDuties = Array.isArray(raw.duties) ? raw.duties : [];
  const duties: DutySubstitution[] = [];
  for (const item of rawDuties) {
    const r = (item ?? {}) as Record<string, unknown>;
    const postId = text(r.postId);
    const after = typeof r.after === "number" && Number.isInteger(r.after) ? r.after : null;
    const substituteId = text(r.substituteId) || null;
    if (!postId || after === null) continue;
    if (substituteId && !teacherIds.has(substituteId)) return { ok: false, error: "Die leerkracht bestaat niet meer." };
    if (duties.some((d) => d.postId === postId && d.after === after)) continue;
    duties.push({ postId, after, substituteId });
  }
  const rawCovers = Array.isArray(raw.covers) ? raw.covers.slice(0, 200) : [];
  const classIds = new Set(data.classes.map((c) => c.id));
  const covers: CoverSubstitution[] = [];
  for (const item of rawCovers) {
    const r = (item ?? {}) as Record<string, unknown>;
    const classId = text(r.classId);
    const period = typeof r.period === "number" && Number.isInteger(r.period) ? r.period : -1;
    const substituteId = text(r.substituteId) || null;
    if (!classIds.has(classId) || period < 0 || period >= data.grid.periods.length) continue;
    if (substituteId && !teacherIds.has(substituteId)) return { ok: false, error: "Die leerkracht bestaat niet meer." };
    if (covers.some((c) => c.classId === classId && c.period === period)) continue;
    covers.push({ classId, period, substituteId });
  }
  return { ok: true, value: { absences, substitutions, duties, covers } };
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
  placements = withMoves(data, placements, date, day.moves);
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
  // Leeg bij een toezicht; dan staat `duty` ingevuld en is `period` de pauze (na dat lesuur).
  lessonId: string;
  period: number;
  duty?: { postName: string; breakName: string };
  // Opvang van een klas op een springuur (lessonId leeg).
  cover?: { classId: string };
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
export function suggestSubstitutions(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  earlier: ReadonlyMap<string, number> = new Map(),
  plan: DutyPlan | null = null,
  careBusy: ReadonlySet<string> = new Set(),
  standby: ReadonlySet<string> = new Set(),
): SubstitutionDay {
  placements = withMoves(data, placements, date, day.moves);
  const affected = affectedLessons(data, placements, date, day.absences);
  const decided = relevantSubstitutions(affected, day.substitutions);
  const out = [...decided];
  // Wie op een uur een klas opvangt, neemt dan geen les over.
  const busy = plan ? new Set([...careBusy, ...coverBusy(data, placements, plan, date, { ...day, moves: [] })]) : careBusy;
  for (const a of affected) {
    if (out.some((s) => s.lessonId === a.lesson.id && s.period === a.period)) continue;
    const [best] = candidatesFor(data, placements, date, a, day.absences, out, earlier, busy, standby);
    if (best) out.push({ lessonId: a.lesson.id, period: a.period, kind: "vervanger", substituteId: best.teacher.id, note: "" });
  }
  // Ook de toezichten van wie afwezig is, met wie het best past en op die pauze nog vrij is.
  const duties = plan ? affectedDuties(data, plan, date, day.absences) : [];
  const dutyOut = relevantDutySubstitutions(duties, day.duties);
  for (const d of duties) {
    if (dutyOut.some((x) => x.postId === d.post.id && x.after === d.after)) continue;
    const [best] = dutySubstituteCandidates(data, placements, plan!, date, d, { ...day, duties: dutyOut });
    if (best) dutyOut.push({ postId: d.post.id, after: d.after, substituteId: best.teacher.id });
  }
  // En de opvang van klassen op een springuur.
  const covers = plan ? affectedCovers(data, placements, plan, date, day.absences) : [];
  const coverOut = relevantCoverSubstitutions(covers, day.covers);
  for (const c of covers) {
    if (coverOut.some((x) => x.classId === c.classId && x.period === c.period)) continue;
    const [best] = coverSubstituteCandidates(data, placements, plan!, date, c, { ...day, moves: [], substitutions: out, covers: coverOut });
    if (best) coverOut.push({ classId: c.classId, period: c.period, substituteId: best.teacher.id });
  }
  return { ...day, substitutions: out, ...(plan ? { duties: dutyOut, covers: coverOut } : {}) };
}

/** Zet de bewaarde dagen om in wat één leerkracht zelf aanbelangt, dag per dag. */
export function mineFrom(
  data: SchoolData,
  placements: Placement[],
  teacherId: string,
  days: ({ date: string } & SubstitutionDay)[],
  plan: DutyPlan | null = null,
): MineItem[] {
  const out: MineItem[] = [];
  for (const row of days) {
    if (plan) {
      const decided = row.duties ?? [];
      for (const d of affectedDuties(data, plan, row.date, row.absences)) {
        const decision = decided.find((x) => x.postId === d.post.id && x.after === d.after) ?? null;
        const role = decision?.substituteId === teacherId ? "overnemen" : d.absent.includes(teacherId) ? "afwezig" : null;
        if (!role) continue;
        out.push({
          date: row.date,
          lessonId: "",
          period: d.after,
          duty: { postName: d.post.name, breakName: breakName(data.grid, d.after) },
          role,
          kind: decision ? (decision.substituteId ? "vervanger" : "vervalt") : null,
          substituteId: decision?.substituteId ?? null,
          note: "",
        });
      }
      const moved = withMoves(data, placements, row.date, row.moves);
      for (const c of affectedCovers(data, moved, plan, row.date, row.absences)) {
        const decision = (row.covers ?? []).find((x) => x.classId === c.classId && x.period === c.period) ?? null;
        const role = decision?.substituteId === teacherId ? "overnemen" : c.absent === teacherId ? "afwezig" : null;
        if (!role) continue;
        out.push({
          date: row.date,
          lessonId: "",
          period: c.period,
          cover: { classId: c.classId },
          role,
          kind: decision ? (decision.substituteId ? "opvang" : "vervalt") : null,
          substituteId: decision?.substituteId ?? null,
          note: "",
        });
      }
    }
    const affected = affectedLessons(data, withMoves(data, placements, row.date, row.moves), row.date, row.absences);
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

// ── Toezichten van afwezigen ────────────────────────────────────────────────

/** Een toezicht op deze dag waarvan (een van) de toezichthouders afwezig is. */
export type AffectedDuty = { post: DutyPost; after: number; absent: string[]; present: string[] };

/** Is iemand rond deze pauze afwezig (het lesuur ervoor of erna; na de laatste les: het laatste lesuur)? */
const awayAroundBreak = (grid: SchoolData["grid"], absences: Absence[], teacherId: string, brk: BreakRef) => {
  const at = breakAfter(grid, brk);
  return (brk.after === END_OF_DAY ? [at] : [at, at + 1]).filter((p) => p >= 0 && p < grid.periods.length).some((p) => absentAt(grid, absences, teacherId, p));
};

/** De toezichten die door afwezigheden zonder (genoeg) toezichthouders vallen, in de volgorde van de dag. */
export function affectedDuties(data: SchoolData, plan: DutyPlan, date: string, absences: Absence[]): AffectedDuty[] {
  const day = dayIndexOf(data.grid, date);
  if (day === null || absences.length === 0) return [];
  const breaks = breaksOf(data.grid).filter((b) => b.day === day);
  const out: AffectedDuty[] = [];
  for (const a of plan.assignments) {
    if (a.day !== day || !breaks.some((b) => b.after === a.after)) continue;
    // Een pauze waarna er geen les is (vrije namiddag, vakantie), heeft geen toezicht nodig.
    if (!schoolOpen(data, date, breakNeedsPeriod(data.grid, a))) continue;
    const post = plan.posts.find((p) => p.id === a.postId);
    if (!post) continue;
    const absent = a.teacherIds.filter((t) => awayAroundBreak(data.grid, absences, t, a));
    if (absent.length === 0) continue;
    out.push({ post, after: a.after, absent, present: a.teacherIds.filter((t) => !absent.includes(t)) });
  }
  return out.sort((x, y) => x.after - y.after || x.post.name.localeCompare(y.post.name, "nl"));
}

/**
 * Wie kan het toezicht overnemen: dezelfde regels als bij het toezichtrooster, zonder wie afwezig is,
 * wie al op die plaats staat of op die pauze al een ander toezicht overneemt.
 */
export function dutySubstituteCandidates(
  data: SchoolData,
  placements: Placement[],
  plan: DutyPlan,
  date: string,
  duty: AffectedDuty,
  day: SubstitutionDay,
): DutyCandidate[] {
  placements = withMoves(data, placements, date, day.moves);
  const index = dayIndexOf(data.grid, date);
  if (index === null) return [];
  const taken = new Set(
    (day.duties ?? []).filter((d) => d.after === duty.after && d.postId !== duty.post.id && d.substituteId).map((d) => d.substituteId!),
  );
  return dutyCandidates(data, placements, plan, { day: index, after: duty.after }, duty.post.id).filter(
    (c) =>
      !awayAroundBreak(data.grid, day.absences, c.teacher.id, { day: index, after: duty.after }) &&
      !duty.absent.includes(c.teacher.id) &&
      !duty.present.includes(c.teacher.id) &&
      !taken.has(c.teacher.id),
  );
}

/** Beslissingen voor toezichten die niet (meer) door een afwezigheid geraakt worden, vallen weg. */
export function relevantDutySubstitutions(affected: AffectedDuty[], decided: DutySubstitution[] = []): DutySubstitution[] {
  return decided.filter((d) => affected.some((a) => a.post.id === d.postId && a.after === d.after));
}

// ── Opvang bij springuren van afwezigen ─────────────────────────────────────

/** Een springuur van een klas op deze dag waarvan wie de klas opvangt afwezig is. */
export type AffectedCover = { classId: string; period: number; absent: string };

/**
 * De opvang (bij Toezichten) die op deze datum echt nodig is: de klas heeft dan nog altijd geen les
 * (ook niet door een verschoven les) en is op school.
 */
export function coversOn(data: SchoolData, placements: Placement[], plan: Pick<DutyPlan, "covers">, date: string): GapCover[] {
  const day = dayIndexOf(data.grid, date);
  const d = parseIsoDate(date);
  if (day === null || !d || !plan.covers?.length) return [];
  const week = weekOn(data, date);
  const holidays = holidaysOf(data.grid);
  const busy = new Set(lessonsOn(data, placements, date).flatMap(({ lesson, placement }) => lesson.class_ids.map((c) => `${c}@${placement.period}`)));
  return plan.covers.filter(
    (c) =>
      c.day === day &&
      (!c.week || c.week === week) &&
      schoolOpen(data, date, c.period) &&
      !busy.has(`${c.classId}@${c.period}`) &&
      !freeFor(holidays, d, partOfPeriod(data.grid, c.period), [c.classId]),
  );
}

/** De opvang die door afwezigheden zonder iemand valt, in de volgorde van de dag. */
export function affectedCovers(data: SchoolData, placements: Placement[], plan: Pick<DutyPlan, "covers">, date: string, absences: Absence[]): AffectedCover[] {
  if (absences.length === 0) return [];
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name ?? "";
  return coversOn(data, placements, plan, date)
    .filter((c) => absentAt(data.grid, absences, c.teacherId, c.period))
    .map((c) => ({ classId: c.classId, period: c.period, absent: c.teacherId }))
    .sort((a, b) => a.period - b.period || className(a.classId).localeCompare(className(b.classId), "nl"));
}

/** Beslissingen voor opvang die niet (meer) door een afwezigheid geraakt wordt, vallen weg. */
export function relevantCoverSubstitutions(affected: AffectedCover[], decided: CoverSubstitution[] = []): CoverSubstitution[] {
  return decided.filter((d) => affected.some((a) => a.classId === d.classId && a.period === d.period));
}

/**
 * Wie de opvang kan overnemen: dezelfde regels als bij het verdelen (die dag op school, dan geen les, niet bij een
 * andere klas), zonder wie afwezig is, wie op dat uur al een les overneemt of al een andere klas opvangt.
 */
export function coverSubstituteCandidates(
  data: SchoolData,
  placements: Placement[],
  plan: Pick<DutyPlan, "covers">,
  date: string,
  cover: AffectedCover,
  day: SubstitutionDay,
): CoverCandidate[] {
  placements = withMoves(data, placements, date, day.moves);
  const index = dayIndexOf(data.grid, date);
  if (index === null) return [];
  const gap = { day: index, period: cover.period, classId: cover.classId, week: weekOn(data, date) };
  const taken = new Set([
    ...day.substitutions.filter((s) => s.period === cover.period && s.substituteId && s.kind !== "vervalt").map((s) => s.substituteId!),
    ...(day.covers ?? []).filter((c) => c.period === cover.period && c.classId !== cover.classId && c.substituteId).map((c) => c.substituteId!),
  ]);
  return coverCandidates(data, placements, plan.covers ?? [], gap).filter(
    (c) => c.teacher.id !== cover.absent && !absentAt(data.grid, day.absences, c.teacher.id, cover.period) && !taken.has(c.teacher.id),
  );
}

/** Wie op deze dag een klas opvangt ("leerkracht@lesuur"): die kan dan geen les overnemen. */
export function coverBusy(data: SchoolData, placements: Placement[], plan: Pick<DutyPlan, "covers"> | null, date: string, day: SubstitutionDay): Set<string> {
  const out = new Set<string>();
  if (!plan) return out;
  placements = withMoves(data, placements, date, day.moves);
  for (const c of coversOn(data, placements, plan, date)) {
    if (!absentAt(data.grid, day.absences, c.teacherId, c.period)) out.add(`${c.teacherId}@${c.period}`);
  }
  for (const c of relevantCoverSubstitutions(affectedCovers(data, placements, plan, date, day.absences), day.covers)) {
    if (c.substituteId) out.add(`${c.substituteId}@${c.period}`);
  }
  return out;
}

/**
 * Wat elke vervanger op deze dag overneemt, als korte zinnen voor een mail: per leerkracht een
 * sleutel (om te weten wat nieuw is) en een tekst.
 */
export function substituteItems(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  plan: DutyPlan | null,
): Map<string, { key: string; text: string }[]> {
  placements = withMoves(data, placements, date, day.moves);
  const out = new Map<string, { key: string; text: string }[]>();
  const add = (id: string, key: string, text: string) => out.set(id, [...(out.get(id) ?? []), { key, text }]);
  const className = (ids: string[]) => ids.map((c) => data.classes.find((x) => x.id === c)?.name ?? "?").join(", ");
  const roomName = (id: string) => data.rooms.find((r) => r.id === id)?.name ?? "";
  const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;
  const note = (text: string) => (text ? ` (${text})` : "");
  const affected = affectedLessons(data, placements, date, day.absences);
  for (const s of relevantSubstitutions(affected, day.substitutions)) {
    if (!s.substituteId || s.kind === "vervalt") continue;
    const a = affected.find((x) => x.lesson.id === s.lessonId && x.period === s.period)!;
    const when = `${ord(s.period + 1)} lesuur (${data.grid.periods[s.period] ?? ""})`;
    const what = `${a.lesson.subject} ${className(a.lesson.class_ids)}${roomName(a.roomId) ? ` in ${roomName(a.roomId)}` : ""}`;
    const task = taskFor(day, s.lessonId, s.period);
    add(s.substituteId, `les:${s.lessonId}@${s.period}:${s.kind}`, `${when}: ${s.kind === "opvang" ? `opvang van ${what}` : what}${note(s.note)}${task ? `. Opdracht: ${task}` : ""}`);
  }
  if (plan) {
    const duties = affectedDuties(data, plan, date, day.absences);
    for (const d of relevantDutySubstitutions(duties, day.duties)) {
      if (!d.substituteId) continue;
      const post = plan.posts.find((p) => p.id === d.postId)?.name ?? "";
      add(d.substituteId, `toezicht:${d.postId}@${d.after}`, `${breakName(data.grid, d.after)}: toezicht op ${post}`);
    }
    for (const c of relevantCoverSubstitutions(affectedCovers(data, placements, plan, date, day.absences), day.covers)) {
      if (!c.substituteId) continue;
      add(c.substituteId, `opvang:${c.classId}@${c.period}`, `${ord(c.period + 1)} lesuur (${data.grid.periods[c.period] ?? ""}): opvang van klas ${className([c.classId])} (springuur)`);
    }
  }
  return out;
}

/** Dezelfde les of hetzelfde toezicht, ongeacht of het vervanging of opvang is. */
const sameTask = (key: string) => key.replace(/:(vervanger|opvang)$/, "");

/**
 * Wat iemand sinds de vorige versie van de dag niet meer overneemt (de les valt weg, iemand anders
 * neemt over, of de afwezige is er toch). Van vervanging naar opvang voor dezelfde les telt niet.
 */
export function lostSubstitutes<T extends { key: string }>(before: Map<string, T[]>, after: Map<string, { key: string }[]>): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const [id, items] of before) {
    const now = new Set((after.get(id) ?? []).map((i) => sameTask(i.key)));
    const lost = items.filter((i) => !now.has(sameTask(i.key)));
    if (lost.length > 0) out.set(id, lost);
  }
  return out;
}

/** Wie er sinds de vorige versie van de dag iets nieuws overneemt. */
export function newSubstitutes(before: Map<string, { key: string }[]>, after: Map<string, { key: string }[]>): string[] {
  return [...after].filter(([id, items]) => items.some((i) => !(before.get(id) ?? []).some((b) => b.key === i.key))).map(([id]) => id);
}

/** Hoeveel weken terug "onlangs" reikt bij het eerlijk kiezen van een vervanger. */
export const RECENT_WEEKS = 4;
const RECENT_MAX_PENALTY = 4;

export type TallyRow = { teacherId: string; lessons: number; opvang: number; duties: number; days: number };

type StoredDay = {
  date: string;
  substitutions: Substitution[];
  duties?: DutySubstitution[] | null;
  covers?: CoverSubstitution[] | null;
  moves?: LessonMove[] | null;
  absences?: Absence[] | null;
};

/** Wie op deze dag als interim de plaats van een afwezige inneemt. */
export const interimsOf = (absences: Absence[] | null | undefined): Set<string> =>
  new Set((absences ?? []).flatMap((a) => (a.interimId ? [a.interimId] : [])));

/**
 * Wat elke leerkracht over een reeks bewaarde dagen overnam: lessen, opvang en toezichten, en op
 * hoeveel dagen. Afwezigheden tellen bewust niet mee: dat is geen overzicht van wie ziek was. Een
 * interim telt niet: die neemt een opdracht over, geen losse vervangingen.
 */
export function substitutionTally(days: StoredDay[]): TallyRow[] {
  const rows = new Map<string, TallyRow & { dates: Set<string> }>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { teacherId: id, lessons: 0, opvang: 0, duties: 0, days: 0, dates: new Set() }));
    return r;
  };
  for (const d of days) {
    const interims = interimsOf(d.absences);
    for (const s of d.substitutions) {
      if (!s.substituteId || s.kind === "vervalt" || interims.has(s.substituteId)) continue;
      const r = row(s.substituteId);
      if (s.kind === "opvang") r.opvang++;
      else r.lessons++;
      r.dates.add(d.date);
    }
    for (const t of d.duties ?? []) {
      if (!t.substituteId || interims.has(t.substituteId)) continue;
      const r = row(t.substituteId);
      r.duties++;
      r.dates.add(d.date);
    }
    // De opvang van een klas op een springuur telt als opvang.
    for (const c of d.covers ?? []) {
      if (!c.substituteId || interims.has(c.substituteId)) continue;
      const r = row(c.substituteId);
      r.opvang++;
      r.dates.add(d.date);
    }
  }
  return [...rows.values()]
    .map(({ dates, ...r }) => ({ ...r, days: dates.size }))
    .sort((a, b) => b.lessons + b.opvang + b.duties - (a.lessons + a.opvang + a.duties) || a.teacherId.localeCompare(b.teacherId));
}

/** Hoe vaak elke leerkracht de voorbije weken (voor `date`, die dag zelf niet) een les of opvang overnam. */
export function recentCounts(days: StoredDay[], date: string): Map<string, number> {
  const from = isoDate(addDays(parseIsoDate(date)!, -7 * RECENT_WEEKS));
  const out = new Map<string, number>();
  for (const r of substitutionTally(days.filter((d) => d.date >= from && d.date < date))) {
    const n = r.lessons + r.opvang;
    if (n > 0) out.set(r.teacherId, n);
  }
  return out;
}

/** Eerste dag van het schooljaar waarin `date` valt (1 september). */
export function schoolYearStart(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return `${m >= 9 ? y : y - 1}-09-01`;
}

export type CareOnDay = { item: CareItem; slot: CareSlot; why: "begeleider afwezig" | "klas niet op school" | "leerling op stage" };

/**
 * Begeleiding van leerlingen op een datum: welke uren vervallen (de begeleider is afwezig of de klas
 * is vrij), en wie op welk lesuur bezig is met begeleiding (`teacherId@lesuur`), zodat die niet ook
 * als vervanger voorgesteld wordt.
 */
export function careOn(
  data: SchoolData,
  plan: CarePlan | null,
  date: string,
  absences: Absence[],
  stages: StagePlan | null = null,
): { cancelled: CareOnDay[]; busy: Set<string> } {
  const cancelled: CareOnDay[] = [];
  const busy = new Set<string>();
  const day = dayIndexOf(data.grid, date);
  const d = parseIsoDate(date);
  if (!plan || day === null || !d) return { cancelled, busy };
  // Een begeleiding die op deze datum (nog) niet loopt, telt niet mee.
  plan = carePlanOn(plan, date);
  const items = new Map(plan.items.map((i) => [i.id, i]));
  const holidays = holidaysOf(data.grid);
  for (const slot of plan.slots) {
    const item = items.get(slot.itemId);
    if (!item || slot.day !== day || !schoolOpen(data, date, slot.period)) continue;
    const classAway =
      freeFor(holidays, d, partOfPeriod(data.grid, slot.period), item.classIds) ||
      item.classIds.every((id) => (data.classes.find((c) => c.id === id)?.unavailable ?? []).some((u) => u.day === day && u.period === slot.period));
    if (absentAt(data.grid, absences, item.staffId, slot.period)) cancelled.push({ item, slot, why: "begeleider afwezig" });
    else if (classAway) cancelled.push({ item, slot, why: "klas niet op school" });
    // Een leerling op stage is die dag niet op school: de begeleider is dan vrij (bv. om te vervangen).
    else if (onStage(data, stages, item.label, item.classIds, date)) cancelled.push({ item, slot, why: "leerling op stage" });
    else busy.add(`${item.staffId}@${slot.period}`);
  }
  cancelled.sort((a, b) => a.slot.period - b.slot.period || a.item.label.localeCompare(b.item.label, "nl"));
  return { cancelled, busy };
}

/** Hoogstens zoveel lesdagen in één keer afwezig melden. */
export const MAX_EXTEND_DAYS = 30;
/** Een interim kan langer: hoogstens zoveel lesdagen (ongeveer een half schooljaar). */
export const MAX_INTERIM_DAYS = 100;

/** De lesdagen na `from` tot en met `until` (vakanties en weekends overgeslagen), hoogstens MAX_EXTEND_DAYS. */
export function schoolDaysAfter(data: Pick<SchoolData, "grid">, from: string, until: string, max = MAX_EXTEND_DAYS): string[] {
  const out: string[] = [];
  let current = from;
  for (let i = 0; i < max; i++) {
    const next = nextSchoolDay(data, current);
    if (next === current || next > until) break;
    out.push(next);
    current = next;
  }
  return out;
}

/** Zet een afwezigheid op een dag; wie er al stond, blijft zoals hij of zij stond. */
export function withAbsence(day: SubstitutionDay, absence: Absence): SubstitutionDay {
  if (day.absences.some((a) => a.teacherId === absence.teacherId)) return day;
  return { ...day, absences: [...day.absences, absence] };
}

// ── De week in één oogopslag ────────────────────────────────────────────────

/** Eén lesdag van de week: is er les, hoeveel mensen zijn afwezig en wat is nog niet geregeld. */
export type WeekDaySummary = { date: string; school: boolean; absent: number; openLessons: number; openDuties: number };

/** De lesdagen (volgens de dagindeling) van de week waarin `date` valt, maandag eerst. */
export function weekDates(data: Pick<SchoolData, "grid">, date: string): string[] {
  const d = parseIsoDate(date);
  if (!d) return [];
  const monday = addDays(d, -((d.getUTCDay() + 6) % 7));
  return data.grid.days.map((_, i) => isoDate(addDays(monday, i)));
}

/**
 * Per lesdag van de week: wie afwezig is en hoeveel lesuren en toezichten nog geen beslissing hebben.
 * `days` zijn de bewaarde dagen; een dag zonder rij heeft niemand afwezig.
 */
export function weekSummary(
  data: SchoolData,
  placements: Placement[],
  date: string,
  days: ({ date: string } & SubstitutionDay)[],
  plan: DutyPlan | null,
): WeekDaySummary[] {
  return weekDates(data, date).map((d) => {
    const school = data.grid.periods.some((_, p) => schoolOpen(data, d, p));
    const row = days.find((x) => x.date === d);
    if (!school || !row || row.absences.length === 0) return { date: d, school, absent: 0, openLessons: 0, openDuties: 0 };
    const affected = affectedLessons(data, withMoves(data, placements, d, row.moves), d, row.absences);
    const duties = plan ? affectedDuties(data, plan, d, row.absences) : [];
    const covers = plan ? affectedCovers(data, withMoves(data, placements, d, row.moves), plan, d, row.absences) : [];
    return {
      date: d,
      school,
      absent: row.absences.length,
      openLessons: affected.length - relevantSubstitutions(affected, row.substitutions).length,
      openDuties: duties.length - relevantDutySubstitutions(duties, row.duties ?? []).length + covers.length - relevantCoverSubstitutions(covers, row.covers).length,
    };
  });
}

/**
 * Mag een leerkracht deze zelf gemelde afwezigheid nog intrekken? Niet meer als de roostermaker al
 * iets beslist heeft voor haar lessen of toezichten; dan regelt de roostermaker het verder.
 */
export function canWithdrawOwnAbsence(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay, teacherId: string, plan: DutyPlan | null): string | null {
  placements = withMoves(data, placements, date, day.moves);
  const own = day.absences.find((a) => a.teacherId === teacherId);
  if (!own) return "Je staat die dag niet afwezig.";
  if (!own.self) return "De roostermaker meldde deze afwezigheid. Vraag het aan de roostermaker als ze niet klopt.";
  const affected = affectedLessons(data, placements, date, day.absences).filter((a) => a.absent.includes(teacherId));
  const decided = relevantSubstitutions(affected, day.substitutions);
  const duties = plan ? affectedDuties(data, plan, date, day.absences).filter((d) => d.absent.includes(teacherId)) : [];
  const dutyDecided = relevantDutySubstitutions(duties, day.duties ?? []);
  const covers = plan ? affectedCovers(data, placements, plan, date, day.absences).filter((c) => c.absent === teacherId) : [];
  const coverDecided = relevantCoverSubstitutions(covers, day.covers);
  if (decided.length > 0 || dutyDecided.length > 0 || coverDecided.length > 0) return "De roostermaker heeft je lessen al geregeld. Vraag het aan de roostermaker om dat terug te draaien.";
  return null;
}

/** Hoeveel lessen en toezichten op een dag nog geen beslissing hebben. */
export function openOnDay(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay, plan: DutyPlan | null): number {
  placements = withMoves(data, placements, date, day.moves);
  const affected = affectedLessons(data, placements, date, day.absences);
  const decided = relevantSubstitutions(affected, day.substitutions);
  const duties = plan ? affectedDuties(data, plan, date, day.absences) : [];
  const dutyDecided = relevantDutySubstitutions(duties, day.duties);
  const covers = plan ? affectedCovers(data, placements, plan, date, day.absences) : [];
  const coverDecided = relevantCoverSubstitutions(covers, day.covers);
  return affected.length - decided.length + duties.length - dutyDecided.length + covers.length - coverDecided.length;
}

export type FilledDay = { date: string; day: SubstitutionDay; filled: number; open: number };

/**
 * Vult de open lessen en toezichten van meerdere dagen na elkaar met het beste voorstel, zoals de knop
 * "Voorstellen" op één dag. Wat al beslist is, blijft. Eerlijk over de dagen heen: wie maandag een les
 * overneemt, telt dinsdag mee bij "nam de voorbije weken al over". `history` zijn de bewaarde dagen
 * van het schooljaar (de dagen zelf mogen erbij zitten: die tellen dan met hun nieuwe stand).
 */
export function suggestForDays(
  data: SchoolData,
  placements: Placement[],
  days: { date: string; day: SubstitutionDay }[],
  history: StoredDay[],
  plan: DutyPlan | null,
  carePlan: CarePlan | null,
  meetingPlan: MeetingPlan | null = null,
  stagePlan: StagePlan | null = null,
): FilledDay[] {
  const ordered = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const touched = new Set(ordered.map((d) => d.date));
  const done: StoredDay[] = history.filter((d) => !touched.has(d.date));
  const out: FilledDay[] = [];
  for (const { date, day } of ordered) {
    const before = openOnDay(data, placements, date, day, plan);
    const earlier = recentCounts(done, date);
    const busy = new Set([...careOn(data, carePlan, date, day.absences, stagePlan).busy, ...meetingBusy(data, meetingPlan, date), ...visitBusy(stagePlan, date)]);
    const next = before === 0 ? day : suggestSubstitutions(data, placements, date, day, earlier, plan, busy, standbyOn(data, meetingPlan, date));
    const open = openOnDay(data, placements, date, next, plan);
    out.push({ date, day: next, filled: before - open, open });
    done.push({ date, substitutions: next.substitutions, duties: next.duties ?? [], covers: next.covers ?? [], absences: next.absences });
  }
  return out;
}

/** De eigen lessen van een afwezige leerkracht op een dag, met de opdracht die er al bij staat. */
export function ownAffected(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  teacherId: string,
): { lessonId: string; period: number; subject: string; classIds: string[]; task: string }[] {
  placements = withMoves(data, placements, date, day.moves);
  return affectedLessons(data, placements, date, day.absences)
    .filter((a) => a.absent.includes(teacherId))
    .map((a) => ({ lessonId: a.lesson.id, period: a.period, subject: a.lesson.subject, classIds: a.lesson.class_ids, task: taskFor(day, a.lesson.id, a.period) }));
}

/** Een afwezigheid met deze opdrachten (zonder opdrachten: zonder het veld). */
export function withTasks(a: Absence, tasks: LessonTask[]): Absence {
  const rest: Absence = { teacherId: a.teacherId, part: a.part, note: a.note, ...(a.self ? { self: true } : {}), ...(a.interimId ? { interimId: a.interimId } : {}) };
  return tasks.length > 0 ? { ...rest, tasks } : rest;
}

// ── Een interim voor een langere afwezigheid ───────────────────────────────

export type InterimResult = { day: SubstitutionDay; filled: number; open: number };

/**
 * Een interim neemt op deze dag alles over van een afwezige leerkracht: elke les en elk toezicht gaat
 * naar de interim, als die op dat uur kan (aanwezig, geen eigen les, geen andere vervanging, niet
 * onbeschikbaar), ook als er al een collega als vervanger stond. Opvang en "les valt weg" blijven,
 * dat zijn bewuste keuzes. Wat de interim niet kan overnemen en nog niets heeft, telt in `open`. De
 * afwezige staat de hele dag afwezig, tenzij er al een halve dag stond.
 */
export function withInterim(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  absence: { teacherId: string; note: string },
  interimId: string,
  plan: DutyPlan | null = null,
  careBusy: ReadonlySet<string> = new Set(),
): InterimResult {
  const has = day.absences.some((a) => a.teacherId === absence.teacherId);
  const absences = has
    ? day.absences.map((a) => (a.teacherId === absence.teacherId ? { ...a, interimId } : a))
    : [...day.absences, { teacherId: absence.teacherId, part: null, note: absence.note, interimId }];
  const next: SubstitutionDay = { ...day, absences };
  if (dayIndexOf(data.grid, date) === null) return { day: next, filled: 0, open: 0 };
  const moved = withMoves(data, placements, date, day.moves);
  const affected = affectedLessons(data, moved, date, absences);
  let out = relevantSubstitutions(affected, day.substitutions);
  let filled = 0;
  let open = 0;
  for (const a of affected) {
    if (!a.absent.includes(absence.teacherId)) continue;
    const same = (s: Substitution) => s.lessonId === a.lesson.id && s.period === a.period;
    const current = out.find(same);
    if (current && (current.kind !== "vervanger" || current.substituteId === interimId)) continue;
    const others = out.filter((s) => !same(s));
    const free = candidatesFor(data, moved, date, a, absences, others, new Map(), careBusy).some((c) => c.teacher.id === interimId);
    if (free) {
      out = [...others, { lessonId: a.lesson.id, period: a.period, kind: "vervanger", substituteId: interimId, note: current?.note ?? "" }];
      filled++;
    } else if (!current) open++;
  }
  let duties = day.duties;
  if (plan) {
    const affectedD = affectedDuties(data, plan, date, absences);
    let dutyOut = relevantDutySubstitutions(affectedD, day.duties);
    for (const d of affectedD) {
      if (!d.absent.includes(absence.teacherId)) continue;
      const same = (x: DutySubstitution) => x.postId === d.post.id && x.after === d.after;
      const current = dutyOut.find(same);
      if (current?.substituteId === interimId) continue;
      const others = dutyOut.filter((x) => !same(x));
      const free = dutySubstituteCandidates(data, placements, plan, date, d, { ...next, duties: others }).some((c) => c.teacher.id === interimId);
      if (free) {
        dutyOut = [...others, { postId: d.post.id, after: d.after, substituteId: interimId }];
        filled++;
      } else if (!current?.substituteId) open++;
    }
    duties = dutyOut;
  }
  return { day: { ...next, substitutions: out, ...(duties ? { duties } : {}) }, filled, open };
}
