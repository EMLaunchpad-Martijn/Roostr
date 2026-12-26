// Examenrooster: in december en juni legt elke klas examens af, meestal één per voormiddag. Roostr
// haalt de examens uit de lessentabel (vakken met genoeg lesuren), zet parallelle klassen van
// hetzelfde leerjaar voor hetzelfde vak op hetzelfde moment, en spreidt de examens van elke klas:
// nooit twee tegelijk, niet meer per dag dan de school toelaat, en zo weinig mogelijk dagen na elkaar.
import { z } from "zod";
import { addDays, freeDay, holidaysOf, isoDate, longDate, parseIsoDate } from "./holidays";
import type { SchoolData } from "./school-schema";

export type ExamPart = "voormiddag" | "namiddag";

/** Een moment voor examens: een halve dag. */
export type ExamMoment = { id: string; date: string; part: ExamPart };

/** Een examen: een vak voor één of meer klassen (parallelle klassen samen). */
export type Exam = { id: string; subject: string; classIds: string[]; hours: number };

export type ExamSlot = { examId: string; momentId: string };

/** Wie toezicht houdt bij een klas op een moment. */
export type ExamDuty = { momentId: string; classId: string; teacherId: string };

/** In welk lokaal een klas op een moment examen aflegt. Twee klassen in één groot lokaal mag, als ze erin passen. */
export type ExamRoom = { momentId: string; classId: string; roomId: string };

export type ExamPlan = {
  name: string;
  moments: ExamMoment[];
  // Hoeveel examens een klas op één dag mag hebben (1 of 2).
  perDay: number;
  exams: Exam[];
  slots: ExamSlot[];
  // Toezichten tijdens de examens: per klas met een examen één toezichter.
  duties?: ExamDuty[];
  // Lokalen tijdens de examens: per klas met een examen een lokaal.
  rooms?: ExamRoom[];
};

export const MAX_MOMENTS = 60;
export const MAX_EXAMS = 400;

export const emptyExamPlan = (): ExamPlan => ({ name: "Examens", moments: [], perDay: 1, exams: [], slots: [] });

type Data = Pick<SchoolData, "classes" | "lessons" | "teachers" | "grid" | "rooms">;

const partOrder = (p: ExamPart) => (p === "voormiddag" ? 0 : 1);

/** De momenten op datum en dagdeel gesorteerd. */
export const sortedMoments = (plan: Pick<ExamPlan, "moments">) =>
  [...plan.moments].sort((a, b) => a.date.localeCompare(b.date) || partOrder(a.part) - partOrder(b.part));

/** "maandag 14 juni 2027, voormiddag" */
export const momentLabel = (m: ExamMoment) => `${longDate(m.date)}, ${m.part}`;

/**
 * De momenten tussen twee datums: elke lesdag (geen weekend, geen vakantie van de hele school) een
 * voormiddag, en met `afternoons` ook een namiddag.
 */
export function momentsBetween(data: Pick<SchoolData, "grid">, from: string, until: string, afternoons: boolean, makeId: () => string): ExamMoment[] {
  const a = parseIsoDate(from);
  const b = parseIsoDate(until);
  if (!a || !b || b < a) return [];
  const holidays = holidaysOf(data.grid);
  const out: ExamMoment[] = [];
  for (let d = a; d <= b && out.length < MAX_MOMENTS; d = addDays(d, 1)) {
    const weekday = (d.getUTCDay() + 6) % 7;
    if (weekday >= Math.min(5, data.grid.days.length) || freeDay(holidays, d)) continue;
    const date = isoDate(d);
    out.push({ id: makeId(), date, part: "voormiddag" });
    if (afternoons && out.length < MAX_MOMENTS) out.push({ id: makeId(), date, part: "namiddag" });
  }
  return out;
}

const yearOf = (name: string) => /^\s*(\d+)/.exec(name)?.[1] ?? null;
const norm = (subject: string) => subject.trim().toLowerCase();

/**
 * De examens uit de lessentabel: per klas elk vak met minstens `minHours` lesuren per week. Met
 * `together` krijgen klassen van hetzelfde leerjaar (zelfde cijfer vooraan) voor hetzelfde vak één
 * gezamenlijk examen.
 */
export function examsFromLessons(data: Data, options: { minHours: number; together: boolean; classIds?: string[] | null }, makeId: () => string): Exam[] {
  const chosen = options.classIds ? new Set(options.classIds) : null;
  const hours = new Map<string, Map<string, { subject: string; hours: number }>>(); // klas -> vak -> uren
  for (const l of data.lessons) {
    for (const c of l.class_ids) {
      if (chosen && !chosen.has(c)) continue;
      const bySubject = hours.get(c) ?? new Map();
      const current = bySubject.get(norm(l.subject));
      bySubject.set(norm(l.subject), { subject: current?.subject ?? l.subject.trim(), hours: (current?.hours ?? 0) + l.hours });
      hours.set(c, bySubject);
    }
  }
  const groups = new Map<string, Exam>();
  for (const c of data.classes) {
    for (const [key, { subject, hours: h }] of hours.get(c.id) ?? []) {
      if (h < options.minHours) continue;
      const year = options.together ? yearOf(c.name) : null;
      const groupKey = year ? `${year}#${key}` : `${c.id}#${key}`;
      const existing = groups.get(groupKey);
      if (existing) {
        existing.classIds.push(c.id);
        existing.hours = Math.max(existing.hours, h);
      } else groups.set(groupKey, { id: makeId(), subject, classIds: [c.id], hours: h });
    }
  }
  return [...groups.values()];
}

// ── Verdelen ────────────────────────────────────────────────────────────────

const dayNumber = (date: string) => Math.round((parseIsoDate(date)?.getTime() ?? 0) / 86_400_000);

type State = { at: Map<string, string>; classMoments: Map<string, Set<string>>; classDays: Map<string, number[]> };

/**
 * Wat het een klas kost als er een examen bij komt op deze dag: een examen de dag ervoor of erna
 * kost 1 (2 als beide vakken zwaar zijn), een tweede examen op dezelfde dag 3.
 */
function classCost(days: number[], day: number): number {
  let cost = 0;
  for (const d of days) {
    if (d === day) cost += 3;
    else if (Math.abs(d - day) === 1) cost += 1;
  }
  return cost;
}

export type ExamResult = { slots: ExamSlot[]; unplaced: string[] };

/**
 * Verdeelt de examens over de momenten. Eerst de examens met de meeste klassen en de meeste uren;
 * telkens op het moment waar de betrokken klassen nog vrij zijn, niet over hun maximum per dag gaan
 * en zo weinig mogelijk examens op aangrenzende dagen hebben. Daarna verschuift en wisselt Roostr
 * examens zolang het voor de klassen beter wordt.
 */
export function planExams(data: Data, plan: ExamPlan): ExamResult {
  // Drie pogingen met een andere voorkeur bij gelijke kost; de beste wint (eerst alles geplaatst,
  // dan het minst dagen na elkaar, dan de gelijkmatigste spreiding).
  const attempts = (["spread", "early", "late"] as const).map((tie) => attempt(data, plan, tie));
  attempts.sort((a, b) => a.unplaced.length - b.unplaced.length || a.total - b.total || a.peak - b.peak);
  return { slots: attempts[0].slots, unplaced: attempts[0].unplaced };
}

function attempt(data: Data, plan: ExamPlan, tie: "spread" | "early" | "late"): ExamResult & { total: number; peak: number } {
  const moments = sortedMoments(plan);
  const position = new Map(moments.map((m, i) => [m.id, i]));
  const momentDay = new Map(moments.map((m) => [m.id, dayNumber(m.date)]));
  const perDay = Math.max(1, Math.min(2, plan.perDay));
  const state: State = { at: new Map(), classMoments: new Map(), classDays: new Map() };
  const load = new Map<string, number>();

  const fits = (exam: Exam, momentId: string) => {
    const day = momentDay.get(momentId)!;
    return exam.classIds.every((c) => !state.classMoments.get(c)?.has(momentId) && (state.classDays.get(c) ?? []).filter((d) => d === day).length < perDay);
  };
  const cost = (exam: Exam, momentId: string) => {
    const day = momentDay.get(momentId)!;
    const heavy = exam.hours >= 4 ? 2 : 1;
    return exam.classIds.reduce((n, c) => n + heavy * classCost(state.classDays.get(c) ?? [], day), 0);
  };
  const put = (exam: Exam, momentId: string) => {
    state.at.set(exam.id, momentId);
    load.set(momentId, (load.get(momentId) ?? 0) + 1);
    for (const c of exam.classIds) {
      state.classMoments.set(c, (state.classMoments.get(c) ?? new Set()).add(momentId));
      state.classDays.set(c, [...(state.classDays.get(c) ?? []), momentDay.get(momentId)!]);
    }
  };
  const take = (exam: Exam) => {
    const momentId = state.at.get(exam.id);
    if (!momentId) return;
    state.at.delete(exam.id);
    load.set(momentId, (load.get(momentId) ?? 1) - 1);
    for (const c of exam.classIds) {
      state.classMoments.get(c)?.delete(momentId);
      const days = state.classDays.get(c) ?? [];
      days.splice(days.indexOf(momentDay.get(momentId)!), 1);
    }
  };
  // Hoeveel keer klassen examens op dezelfde dag (3) of op twee dagen na elkaar (1) hebben.
  const total = () => {
    let sum = 0;
    for (const days of state.classDays.values()) {
      for (let i = 0; i < days.length; i++) for (let j = i + 1; j < days.length; j++) sum += days[i] === days[j] ? 3 : Math.abs(days[i] - days[j]) === 1 ? 1 : 0;
    }
    return sum;
  };
  const best = (exam: Exam) => {
    let found: { id: string; cost: number; load: number } | null = null;
    for (const m of moments) {
      if (!fits(exam, m.id)) continue;
      const c = cost(exam, m.id);
      const l = load.get(m.id) ?? 0;
      const order = tie === "spread" ? l : tie === "early" ? position.get(m.id)! : -position.get(m.id)!;
      if (!found || c < found.cost || (c === found.cost && order < found.load)) found = { id: m.id, cost: c, load: order };
    }
    return found;
  };

  const exams = [...plan.exams].sort((a, b) => b.classIds.length - a.classIds.length || b.hours - a.hours || a.subject.localeCompare(b.subject, "nl"));
  const unplaced: string[] = [];
  for (const exam of exams) {
    const found = best(exam);
    if (found) put(exam, found.id);
    else unplaced.push(exam.id);
  }
  for (let round = 0; round < 20; round++) {
    let better = false;
    for (const exam of exams) {
      const was = state.at.get(exam.id);
      if (!was) continue;
      take(exam);
      const now = cost(exam, was);
      const found = best(exam);
      if (found && found.cost < now) {
        put(exam, found.id);
        better = true;
      } else put(exam, was);
    }
    // Twee examens van dezelfde klas van moment wisselen, als dat de klassen minder dagen na elkaar geeft.
    for (let i = 0; i < exams.length; i++) {
      for (let j = i + 1; j < exams.length; j++) {
        const a = exams[i];
        const b = exams[j];
        const ma = state.at.get(a.id);
        const mb = state.at.get(b.id);
        if (!ma || !mb || ma === mb || !a.classIds.some((c) => b.classIds.includes(c))) continue;
        const before = total();
        take(a);
        take(b);
        if (fits(a, mb)) {
          put(a, mb);
          if (fits(b, ma)) {
            put(b, ma);
            if (total() < before) {
              better = true;
              continue;
            }
            take(b);
          }
          take(a);
        }
        put(a, ma);
        put(b, mb);
      }
    }
    if (!better) break;
  }
  return {
    slots: exams.flatMap((e) => (state.at.has(e.id) ? [{ examId: e.id, momentId: state.at.get(e.id)! }] : [])),
    unplaced,
    total: total(),
    peak: Math.max(0, ...load.values()),
  };
}

// ── Nakijken en overzichten ─────────────────────────────────────────────────

export type ExamIssue = { examIds: string[]; text: string };

/** Wat er niet klopt: een klas met twee examens tegelijk, te veel op één dag, een examen zonder moment. */
export function examIssues(data: Data, plan: ExamPlan): ExamIssue[] {
  const className = new Map(data.classes.map((c) => [c.id, c.name]));
  const moments = new Map(plan.moments.map((m) => [m.id, m]));
  const exams = new Map(plan.exams.map((e) => [e.id, e]));
  const issues: ExamIssue[] = [];
  const byClassMoment = new Map<string, string>();
  const byClassDay = new Map<string, string[]>();
  for (const s of plan.slots) {
    const exam = exams.get(s.examId);
    const moment = moments.get(s.momentId);
    if (!exam || !moment) continue;
    for (const c of exam.classIds) {
      const k = `${c}#${moment.id}`;
      const other = byClassMoment.get(k);
      if (other) issues.push({ examIds: [other, exam.id], text: `${className.get(c)} heeft ${momentLabel(moment)} twee examens: ${exams.get(other)?.subject} en ${exam.subject}.` });
      else byClassMoment.set(k, exam.id);
      const dk = `${c}#${moment.date}`;
      byClassDay.set(dk, [...(byClassDay.get(dk) ?? []), exam.id]);
    }
  }
  for (const [k, ids] of byClassDay) {
    if (ids.length <= plan.perDay) continue;
    const [classId, date] = k.split("#");
    issues.push({ examIds: ids, text: `${className.get(classId)} heeft op ${longDate(date)} ${ids.length} examens, er mogen er ${plan.perDay}.` });
  }
  if (plan.slots.length > 0) {
    const placed = new Set(plan.slots.filter((s) => moments.has(s.momentId)).map((s) => s.examId));
    const missing = plan.exams.filter((e) => !placed.has(e.id));
    if (missing.length > 0) {
      issues.push({
        examIds: missing.map((e) => e.id),
        text: `Nog geen moment voor ${missing.slice(0, 8).map((e) => `${e.subject} (${e.classIds.map((c) => className.get(c)).join(", ")})`).join(", ")}${missing.length > 8 ? " …" : ""}.`,
      });
    }
  }
  return issues;
}

/** Het examenrooster van een klas, in volgorde. */
export function classExams(plan: ExamPlan, classId: string): { moment: ExamMoment; exam: Exam }[] {
  const moments = new Map(plan.moments.map((m) => [m.id, m]));
  const exams = new Map(plan.exams.map((e) => [e.id, e]));
  return plan.slots
    .filter((s) => exams.get(s.examId)?.classIds.includes(classId) && moments.has(s.momentId))
    .map((s) => ({ moment: moments.get(s.momentId)!, exam: exams.get(s.examId)! }))
    .sort((a, b) => a.moment.date.localeCompare(b.moment.date) || partOrder(a.moment.part) - partOrder(b.moment.part));
}

/** Hoeveel keer een klas examens op twee dagen na elkaar heeft (opgeteld over alle klassen). */
export function examStreaks(data: Data, plan: ExamPlan): number {
  let n = 0;
  for (const c of data.classes) {
    const days = [...new Set(classExams(plan, c.id).map((x) => dayNumber(x.moment.date)))].sort((a, b) => a - b);
    for (let i = 1; i < days.length; i++) if (days[i] - days[i - 1] === 1) n++;
  }
  return n;
}

/** De examens van de vakken die een leerkracht geeft (om te weten wanneer er te verbeteren valt). */
export function teacherExams(data: Data, plan: ExamPlan, teacherId: string): { moment: ExamMoment; exam: Exam }[] {
  const mine = new Set(data.lessons.filter((l) => l.teacher_ids.includes(teacherId)).flatMap((l) => l.class_ids.map((c) => `${c}#${norm(l.subject)}`)));
  const moments = new Map(plan.moments.map((m) => [m.id, m]));
  return plan.slots
    .map((s) => ({ moment: moments.get(s.momentId), exam: plan.exams.find((e) => e.id === s.examId) }))
    .filter((x): x is { moment: ExamMoment; exam: Exam } => !!x.moment && !!x.exam && x.exam.classIds.some((c) => mine.has(`${c}#${norm(x.exam!.subject)}`)))
    .sort((a, b) => a.moment.date.localeCompare(b.moment.date) || partOrder(a.moment.part) - partOrder(b.moment.part));
}

// ── Bewaren ─────────────────────────────────────────────────────────────────

const schema = z.object({
  name: z.string().trim().max(80),
  moments: z.array(z.object({ id: z.string().min(1).max(40), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), part: z.enum(["voormiddag", "namiddag"]) })).max(MAX_MOMENTS),
  perDay: z.number().int().min(1).max(2),
  exams: z
    .array(z.object({ id: z.string().min(1).max(40), subject: z.string().trim().min(1, "Elk examen heeft een vak nodig.").max(60), classIds: z.array(z.string()).min(1).max(40), hours: z.number().min(0).max(40) }))
    .max(MAX_EXAMS),
  slots: z.array(z.object({ examId: z.string(), momentId: z.string() })).max(MAX_EXAMS),
  duties: z.array(z.object({ momentId: z.string(), classId: z.string(), teacherId: z.string() })).max(5000).optional(),
  rooms: z.array(z.object({ momentId: z.string(), classId: z.string(), roomId: z.string() })).max(5000).optional(),
});

/** Kijkt een examenrooster na voor het bewaard wordt; wat niet meer bestaat valt weg. */
export function cleanExamPlan(data: Data, input: unknown): { ok: true; value: ExamPlan } | { ok: false; error: string } {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Het examenrooster is niet geldig." };
  const plan = parsed.data;
  if (new Set(plan.moments.map((m) => m.id)).size !== plan.moments.length) return { ok: false, error: "Twee momenten hebben dezelfde sleutel." };
  if (new Set(plan.moments.map((m) => `${m.date}#${m.part}`)).size !== plan.moments.length) return { ok: false, error: "Een moment staat er twee keer in." };
  const classes = new Set(data.classes.map((c) => c.id));
  const exams = plan.exams.map((e) => ({ ...e, classIds: [...new Set(e.classIds.filter((c) => classes.has(c)))] })).filter((e) => e.classIds.length > 0);
  const examIds = new Set(exams.map((e) => e.id));
  const momentIds = new Set(plan.moments.map((m) => m.id));
  const seen = new Set<string>();
  const slots = plan.slots.filter((s) => {
    if (!examIds.has(s.examId) || !momentIds.has(s.momentId) || seen.has(s.examId)) return false;
    seen.add(s.examId);
    return true;
  });
  const teachers = new Set(data.teachers.map((t) => t.id));
  const needed = new Set(examSeats({ ...plan, exams, slots }).map((x) => `${x.momentId}#${x.classId}`));
  const taken = new Set<string>();
  const duties = (plan.duties ?? []).filter((d) => {
    const k = `${d.momentId}#${d.classId}`;
    if (!needed.has(k) || !teachers.has(d.teacherId) || taken.has(k)) return false;
    taken.add(k);
    return true;
  });
  const roomIds = new Set(data.rooms.map((r) => r.id));
  const placed = new Set<string>();
  const rooms = (plan.rooms ?? []).filter((r) => {
    const k = `${r.momentId}#${r.classId}`;
    if (!needed.has(k) || !roomIds.has(r.roomId) || placed.has(k)) return false;
    placed.add(k);
    return true;
  });
  return { ok: true, value: { ...plan, name: plan.name || "Examens", exams, slots, duties, rooms } };
}

// ── Toezichten tijdens de examens ───────────────────────────────────────────

/** Elke klas die op een moment examen heeft: daar is een toezichter nodig. */
export function examSeats(plan: Pick<ExamPlan, "exams" | "slots">): { momentId: string; classId: string; examId: string }[] {
  const exams = new Map(plan.exams.map((e) => [e.id, e]));
  return plan.slots.flatMap((s) => (exams.get(s.examId)?.classIds ?? []).map((classId) => ({ momentId: s.momentId, classId, examId: s.examId })));
}

/** De lesuren van een dagdeel: de voormiddag loopt tot de middagpauze. */
function periodsOf(grid: Data["grid"], part: ExamPart): number[] {
  const lastMorning = grid.lunch_after ?? Math.ceil(grid.periods.length / 2) - 1;
  return grid.periods.map((_, p) => p).filter((p) => (part === "voormiddag" ? p <= lastMorning : p > lastMorning));
}

/** Kan deze leerkracht op dit moment? Niet als die het hele dagdeel als "niet beschikbaar" heeft (deeltijds). */
export function canSupervise(data: Data, teacherId: string, moment: ExamMoment): boolean {
  const teacher = data.teachers.find((t) => t.id === teacherId);
  const d = parseIsoDate(moment.date);
  if (!teacher || !d) return false;
  const day = (d.getUTCDay() + 6) % 7;
  const periods = periodsOf(data.grid, moment.part);
  return periods.length === 0 || !periods.every((p) => teacher.unavailable.some((u) => u.day === day && u.period === p));
}

/**
 * Verdeelt de toezichten eerlijk: per klas met een examen één leerkracht, nooit twee klassen tegelijk,
 * telkens wie tot nu toe het minst toezicht had en liefst niet twee dagdelen na elkaar. Begeleiders en
 * therapeuten doen niet mee. Vastgezette toezichten (`keep`) blijven.
 */
export function planExamDuties(data: Data, plan: ExamPlan, keep: ExamDuty[] = []): { duties: ExamDuty[]; open: { momentId: string; classId: string }[] } {
  const moments = sortedMoments(plan);
  const momentOf = new Map(moments.map((m) => [m.id, m]));
  const seats = examSeats(plan)
    .filter((x) => momentOf.has(x.momentId))
    .sort((a, b) => moments.indexOf(momentOf.get(a.momentId)!) - moments.indexOf(momentOf.get(b.momentId)!) || a.classId.localeCompare(b.classId));
  const pool = data.teachers.filter((t) => !t.role || t.role === "leerkracht").sort((a, b) => a.name.localeCompare(b.name, "nl"));
  const count = new Map<string, number>();
  const busy = new Set<string>(); // leerkracht#moment
  const duties: ExamDuty[] = [];
  const keptAt = new Map<string, ExamDuty>();
  for (const k of keep) {
    if (!seats.some((x) => x.momentId === k.momentId && x.classId === k.classId) || busy.has(`${k.teacherId}#${k.momentId}`)) continue;
    keptAt.set(`${k.momentId}#${k.classId}`, k);
    busy.add(`${k.teacherId}#${k.momentId}`);
    count.set(k.teacherId, (count.get(k.teacherId) ?? 0) + 1);
  }
  const previous = (m: ExamMoment) => moments[moments.indexOf(m) - 1];
  const open: { momentId: string; classId: string }[] = [];
  for (const seat of seats) {
    const kept = keptAt.get(`${seat.momentId}#${seat.classId}`);
    if (kept) {
      duties.push(kept);
      continue;
    }
    const moment = momentOf.get(seat.momentId)!;
    const before = previous(moment);
    let best: { id: string; score: number } | null = null;
    for (const t of pool) {
      if (busy.has(`${t.id}#${moment.id}`) || !canSupervise(data, t.id, moment)) continue;
      const inARow = before && before.date === moment.date && busy.has(`${t.id}#${before.id}`) ? 0.5 : 0;
      const score = (count.get(t.id) ?? 0) + inARow;
      if (!best || score < best.score) best = { id: t.id, score };
    }
    if (!best) {
      open.push({ momentId: seat.momentId, classId: seat.classId });
      continue;
    }
    duties.push({ momentId: seat.momentId, classId: seat.classId, teacherId: best.id });
    busy.add(`${best.id}#${moment.id}`);
    count.set(best.id, (count.get(best.id) ?? 0) + 1);
  }
  return { duties, open };
}

/** Wat er niet klopt aan de toezichten: iemand bij twee klassen tegelijk, of iemand die er dan niet is. */
export function examDutyIssues(data: Data, plan: ExamPlan): string[] {
  const moments = new Map(plan.moments.map((m) => [m.id, m]));
  const teacherName = new Map(data.teachers.map((t) => [t.id, t.name]));
  const className = new Map(data.classes.map((c) => [c.id, c.name]));
  const out: string[] = [];
  const seen = new Map<string, string>();
  for (const d of plan.duties ?? []) {
    const m = moments.get(d.momentId);
    if (!m) continue;
    const k = `${d.teacherId}#${d.momentId}`;
    const other = seen.get(k);
    if (other) out.push(`${teacherName.get(d.teacherId)} houdt ${momentLabel(m)} toezicht bij ${className.get(other)} en bij ${className.get(d.classId)}.`);
    else seen.set(k, d.classId);
    if (!canSupervise(data, d.teacherId, m)) out.push(`${teacherName.get(d.teacherId)} is ${momentLabel(m)} niet op school.`);
  }
  return out;
}

/** De toezichten van een leerkracht, in volgorde. */
export function teacherExamDuties(plan: ExamPlan, teacherId: string): { moment: ExamMoment; classId: string }[] {
  const moments = new Map(plan.moments.map((m) => [m.id, m]));
  return (plan.duties ?? [])
    .filter((d) => d.teacherId === teacherId && moments.has(d.momentId))
    .map((d) => ({ moment: moments.get(d.momentId)!, classId: d.classId }))
    .sort((a, b) => a.moment.date.localeCompare(b.moment.date) || partOrder(a.moment.part) - partOrder(b.moment.part));
}

// ── Lokalen tijdens de examens ──────────────────────────────────────────────

/** Het soort lokaal waar de meeste lesuren in staan: een gewoon klaslokaal, geen labo of sporthal. */
function commonRoomType(data: Data): string | null {
  const hours = new Map<string, number>();
  for (const l of data.lessons) if (l.room_type) hours.set(l.room_type, (hours.get(l.room_type) ?? 0) + l.hours);
  return [...hours].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Geeft elke klas met een examen een lokaal: haar eigen klaslokaal als ze er een heeft, anders liefst
 * hetzelfde lokaal als bij haar vorige examen, een gewoon klaslokaal op haar campus waar ze in past. Nooit
 * twee klassen in één lokaal (dat kan wel met de hand, voor een groot lokaal). Vastgezette lokalen (`keep`) blijven.
 */
export function planExamRooms(data: Data, plan: ExamPlan, keep: ExamRoom[] = []): { rooms: ExamRoom[]; open: { momentId: string; classId: string }[] } {
  const moments = sortedMoments(plan);
  const order = new Map(moments.map((m, i) => [m.id, i]));
  const seats = examSeats(plan)
    .filter((x) => order.has(x.momentId))
    .sort((a, b) => order.get(a.momentId)! - order.get(b.momentId)! || a.classId.localeCompare(b.classId));
  const common = commonRoomType(data);
  const classOf = new Map(data.classes.map((c) => [c.id, c]));
  const homeOf = new Map(data.classes.filter((c) => c.home_room_id).map((c) => [c.home_room_id!, c.id]));
  const used = new Set<string>(); // lokaal#moment
  const last = new Map<string, string>(); // klas -> lokaal van haar vorige examen
  const kept = new Map<string, ExamRoom>();
  for (const k of keep) {
    if (!seats.some((x) => x.momentId === k.momentId && x.classId === k.classId) || !data.rooms.some((r) => r.id === k.roomId)) continue;
    kept.set(`${k.momentId}#${k.classId}`, k);
    used.add(`${k.roomId}#${k.momentId}`);
  }
  const rooms: ExamRoom[] = [];
  const open: { momentId: string; classId: string }[] = [];
  const seen = new Set<string>();
  for (const seat of seats) {
    const key = `${seat.momentId}#${seat.classId}`;
    if (seen.has(key)) continue; // twee examens tegelijk voor één klas: één lokaal
    seen.add(key);
    const k = kept.get(key);
    if (k) {
      rooms.push(k);
      last.set(seat.classId, k.roomId);
      continue;
    }
    const cls = classOf.get(seat.classId);
    const size = cls?.size ?? 0;
    // Klassen die op dit moment examen hebben: hun eigen lokaal blijft voor hen.
    const busyHere = new Set(seats.filter((x) => x.momentId === seat.momentId).map((x) => x.classId));
    let best: { id: string; score: number } | null = null;
    for (const r of data.rooms) {
      if (used.has(`${r.id}#${seat.momentId}`)) continue;
      const owner = homeOf.get(r.id);
      if (owner && owner !== seat.classId && busyHere.has(owner)) continue;
      let score = 0;
      if (cls?.home_room_id === r.id) score -= 100;
      if (last.get(seat.classId) === r.id) score -= 20;
      if (r.capacity < size) score += 50;
      if (common && r.type !== common) score += 30;
      if (cls?.campus && r.campus && r.campus !== cls.campus) score += 40;
      if (owner && owner !== seat.classId) score += 5;
      score += Math.max(0, r.capacity - size) / 100; // liefst niet groter dan nodig
      if (!best || score < best.score) best = { id: r.id, score };
    }
    if (!best) {
      open.push({ momentId: seat.momentId, classId: seat.classId });
      continue;
    }
    rooms.push({ momentId: seat.momentId, classId: seat.classId, roomId: best.id });
    used.add(`${best.id}#${seat.momentId}`);
    last.set(seat.classId, best.id);
  }
  return { rooms, open };
}

/** Wat er niet klopt aan de lokalen: een lokaal waar de klassen samen niet in passen. */
export function examRoomIssues(data: Data, plan: ExamPlan): string[] {
  const moments = new Map(plan.moments.map((m) => [m.id, m]));
  const room = new Map(data.rooms.map((r) => [r.id, r]));
  const cls = new Map(data.classes.map((c) => [c.id, c]));
  const together = new Map<string, string[]>(); // lokaal#moment -> klassen
  for (const r of plan.rooms ?? []) {
    const k = `${r.roomId}#${r.momentId}`;
    together.set(k, [...(together.get(k) ?? []), r.classId]);
  }
  const out: string[] = [];
  for (const [k, classIds] of together) {
    const [roomId, momentId] = k.split("#");
    const r = room.get(roomId);
    const m = moments.get(momentId);
    if (!r || !m) continue;
    const size = classIds.reduce((n, c) => n + (cls.get(c)?.size ?? 0), 0);
    if (size > r.capacity) {
      const names = classIds.map((c) => cls.get(c)?.name ?? "?").join(" en ");
      out.push(`${r.name} is ${momentLabel(m)} te klein voor ${names} (${size} leerlingen, plaats voor ${r.capacity}).`);
    }
  }
  return out;
}

/** In welk lokaal een klas op een moment examen heeft. */
export function examRoomOf(plan: Pick<ExamPlan, "rooms">, momentId: string, classId: string): string | null {
  return plan.rooms?.find((r) => r.momentId === momentId && r.classId === classId)?.roomId ?? null;
}

export function pruneExamPlan(data: Data, plan: ExamPlan): ExamPlan {
  const result = cleanExamPlan(data, plan);
  return result.ok ? result.value : emptyExamPlan();
}
