// Overleg: een vast lesuur per week waarop een groep collega's samen vrij is, zoals het multidisciplinair overleg
// (MDO) van een klasteam in het buitengewoon onderwijs, een vakgroep of een werkgroep. Roostr zoekt uren waarop
// iedereen vrij is in het huidige rooster, en houdt de gekozen uren vrij wanneer het een nieuw rooster berekent.
// Permanentie werkt op dezelfde manier, voor één collega: op die uren staat die klaar om te vervangen, en wie
// vervangingen regelt, krijgt die collega eerst voorgesteld.
import type { CarePlan } from "./care";
import type { SchoolData } from "./school-schema";
import { dayIndexOf, schoolOpen } from "./substitutions";
import type { Placement, Slot } from "./types";

export type MeetingKind = "overleg" | "permanentie";

export type Meeting = {
  id: string;
  // Leeg of "overleg": een overleg. "permanentie": één collega die klaarstaat om te vervangen.
  kind?: MeetingKind;
  name: string;
  staffIds: string[];
  // Hoeveel lesuren per week.
  sessions: number;
  // De gekozen lesuren (hoogstens `sessions`).
  slots: Slot[];
};

export type MeetingPlan = { meetings: Meeting[] };

export const emptyMeetingPlan = (): MeetingPlan => ({ meetings: [] });

export const MAX_MEETINGS = 100;
export const MAX_STAFF = 80;
export const MAX_SESSIONS = 5;
export const MAX_STANDBY_SESSIONS = 10;
export const NAME_MAX = 60;

export type Blocker = { staffId: string; reason: string };

export type MeetingOption = {
  day: number;
  period: number;
  // Wie dan niet kan, met de reden (leeg: iedereen is vrij).
  blockers: Blocker[];
  // Lager is beter: een uur dat een springuur vult of aansluit bij de lessen, op een dag dat iedereen er is.
  cost: number;
  notes: string[];
};

type Clean<T> = { ok: true; value: T } | { ok: false; error: string };

export const isStandby = (m: Pick<Meeting, "kind">) => m.kind === "permanentie";
export const maxSessions = (m: Pick<Meeting, "kind">) => (isStandby(m) ? MAX_STANDBY_SESSIONS : MAX_SESSIONS);

const key = (staffId: string, day: number, period: number) => `${staffId}@${day}@${period}`;
const sameSlot = (a: Slot, b: Slot) => a.day === b.day && a.period === b.period;

/** Wat elk personeelslid op elk lesuur van de week doet buiten het overleg: les, begeleiding of niet beschikbaar. */
function weekBusy(data: SchoolData, placements: Placement[], care: CarePlan | null): Map<string, string> {
  const busy = new Map<string, string>();
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name ?? "?";
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  for (const p of placements) {
    const lesson = lessons.get(p.lesson_id);
    if (!lesson) continue;
    for (const t of lesson.teacher_ids) {
      const k = key(t, p.day, p.period);
      if (!busy.has(k)) busy.set(k, `geeft ${lesson.subject} aan ${lesson.class_ids.map(className).join(" + ")}`);
    }
  }
  if (care) {
    const items = new Map(care.items.map((i) => [i.id, i]));
    for (const s of care.slots) {
      const item = items.get(s.itemId);
      if (item && !busy.has(key(item.staffId, s.day, s.period))) busy.set(key(item.staffId, s.day, s.period), "heeft begeleiding van een leerling");
    }
  }
  for (const t of data.teachers) for (const s of t.unavailable) if (!busy.has(key(t.id, s.day, s.period))) busy.set(key(t.id, s.day, s.period), "is dan niet beschikbaar");
  return busy;
}

/** Wie op dit uur niet naar dit overleg kan, en waarom. Een ander overleg met dezelfde collega's telt ook. */
function blockersAt(data: SchoolData, busy: Map<string, string>, plan: MeetingPlan, meeting: Meeting, slot: Slot): Blocker[] {
  const out: Blocker[] = [];
  for (const staffId of meeting.staffIds) {
    const reason = busy.get(key(staffId, slot.day, slot.period));
    if (reason) {
      out.push({ staffId, reason });
      continue;
    }
    const other = plan.meetings.find((m) => m.id !== meeting.id && m.staffIds.includes(staffId) && m.slots.some((s) => sameSlot(s, slot)));
    if (other) out.push({ staffId, reason: `heeft dan ${other.name}` });
  }
  return out;
}

/** De lesuren die er echt zijn: binnen de dagindeling en niet dicht. */
function openSlots(data: Pick<SchoolData, "grid">): Slot[] {
  const out: Slot[] = [];
  for (let day = 0; day < data.grid.days.length; day++)
    for (let period = 0; period < data.grid.periods.length; period++)
      if (!data.grid.closed.some((s) => s.day === day && s.period === period)) out.push({ day, period });
  return out;
}

/**
 * Alle lesuren van de week voor dit overleg, het best passende eerst: eerst de uren waarop iedereen kan, dan die met
 * één of twee collega's die niet kunnen (met de reden). Een uur in een springuur of net voor of na de lessen kost
 * niets; een uur dat een springuur maakt kost wat; een dag waarop iemand anders niet naar school komt kost veel.
 */
export function meetingOptions(data: SchoolData, placements: Placement[], care: CarePlan | null, plan: MeetingPlan, meeting: Meeting): MeetingOption[] {
  const busy = weekBusy(data, placements, care);
  const name = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "?";
  // De lesuren waarop iemand al op school is (les, begeleiding of een ander overleg), per dag.
  const atSchool = (staffId: string, day: number): number[] => {
    const periods: number[] = [];
    for (let p = 0; p < data.grid.periods.length; p++) {
      const reason = busy.get(key(staffId, day, p));
      if (reason && reason !== "is dan niet beschikbaar") periods.push(p);
      else if (plan.meetings.some((m) => m.id !== meeting.id && m.staffIds.includes(staffId) && m.slots.some((s) => s.day === day && s.period === p))) periods.push(p);
    }
    return periods;
  };
  const options: MeetingOption[] = [];
  for (const slot of openSlots(data)) {
    const blockers = blockersAt(data, busy, plan, meeting, slot);
    let cost = 0;
    const notes: string[] = [];
    const away: string[] = [];
    const gap: string[] = [];
    const fills: string[] = [];
    for (const staffId of meeting.staffIds) {
      if (blockers.some((b) => b.staffId === staffId)) continue;
      const periods = atSchool(staffId, slot.day);
      if (periods.length === 0) {
        cost += 4;
        away.push(name(staffId));
        continue;
      }
      const first = Math.min(...periods);
      const last = Math.max(...periods);
      if (slot.period > first && slot.period < last) fills.push(name(staffId));
      else if (slot.period === first - 1 || slot.period === last + 1) continue;
      else {
        cost += 1;
        gap.push(name(staffId));
      }
    }
    if (isStandby(meeting)) {
      // Permanentie liefst verspreid: een uur waarop nog niemand klaarstaat, eerst; niet te veel op één dag.
      const others = plan.meetings.filter((m) => m.id !== meeting.id && isStandby(m) && m.slots.some((s) => sameSlot(s, slot))).length;
      cost += 3 * others;
      if (others === 0) notes.push("nog niemand met permanentie");
      if (meeting.slots.filter((s) => s.day === slot.day).length >= 2) cost += 3;
    } else if (meeting.slots.some((s) => s.day === slot.day && s.period !== slot.period)) cost += 3;
    if (fills.length > 0) notes.push(`vult een springuur van ${listNames(fills)}`);
    if (gap.length > 0) notes.push(`een springuur erbij voor ${listNames(gap)}`);
    if (away.length > 0) notes.push(`${listNames(away)} ${away.length === 1 ? "heeft" : "hebben"} die dag geen les`);
    options.push({ ...slot, blockers, cost, notes });
  }
  return options.sort((a, b) => a.blockers.length - b.blockers.length || a.cost - b.cost || a.day - b.day || a.period - b.period);
}

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  if (names.length > 3) return `${names.slice(0, 2).join(", ")} en ${names.length - 2} anderen`;
  return `${names.slice(0, -1).join(", ")} en ${names[names.length - 1]}`;
}

/** Gekozen uren waarop iemand intussen niet meer kan (bijvoorbeeld na een nieuw rooster). */
export function meetingConflicts(
  data: SchoolData,
  placements: Placement[],
  care: CarePlan | null,
  plan: MeetingPlan,
): { meeting: Meeting; slot: Slot; blockers: Blocker[] }[] {
  const busy = weekBusy(data, placements, care);
  return plan.meetings.flatMap((meeting) =>
    meeting.slots.map((slot) => ({ meeting, slot, blockers: blockersAt(data, busy, plan, meeting, slot) })).filter((c) => c.blockers.length > 0),
  );
}

/** De overlegmomenten van één personeelslid, per dag en lesuur. */
export function meetingsOf(plan: MeetingPlan | null, staffId: string): { meeting: Meeting; slot: Slot }[] {
  if (!plan) return [];
  return plan.meetings
    .filter((m) => m.staffIds.includes(staffId))
    .flatMap((meeting) => meeting.slots.map((slot) => ({ meeting, slot })))
    .sort((a, b) => a.slot.day - b.slot.day || a.slot.period - b.slot.period);
}

/** Het overleg op één datum (op een vrije dag of als de school dicht is: niets). */
export function meetingsOn(data: SchoolData, plan: MeetingPlan | null, date: string): { meeting: Meeting; period: number }[] {
  const day = dayIndexOf(data.grid, date);
  if (!plan || day === null) return [];
  return plan.meetings
    .flatMap((meeting) => meeting.slots.filter((s) => s.day === day && schoolOpen(data, date, s.period)).map((s) => ({ meeting, period: s.period })))
    .sort((a, b) => a.period - b.period || a.meeting.name.localeCompare(b.meeting.name, "nl"));
}

/**
 * De gegevens zoals de solver ze krijgt: wie overleg heeft, is op die uren niet beschikbaar voor les. Zo blijft het
 * overleg ook in een nieuw rooster staan. Alleen voor de berekening en de controle, nooit om te bewaren.
 */
export function withMeetingTimes<T extends Pick<SchoolData, "teachers">>(school: T, plan: MeetingPlan | null | undefined): T {
  if (!plan || plan.meetings.every((m) => m.slots.length === 0)) return school;
  const extra = new Map<string, Slot[]>();
  for (const m of plan.meetings) for (const id of m.staffIds) extra.set(id, [...(extra.get(id) ?? []), ...m.slots]);
  return {
    ...school,
    teachers: school.teachers.map((t) => {
      const more = (extra.get(t.id) ?? []).filter((s, i, all) => !t.unavailable.some((u) => sameSlot(u, s)) && all.findIndex((x) => sameSlot(x, s)) === i);
      return more.length === 0 ? t : { ...t, unavailable: [...t.unavailable, ...more] };
    }),
  };
}

/** De collega's van een klas: wie er les geeft en wie er leerlingen begeleidt. Voor het MDO van een klasteam. */
export function classTeam(data: SchoolData, care: CarePlan | null, classId: string): string[] {
  const ids = new Set<string>();
  for (const l of data.lessons) if (l.class_ids.includes(classId)) for (const t of l.teacher_ids) ids.add(t);
  for (const i of care?.items ?? []) if (i.classIds.includes(classId)) ids.add(i.staffId);
  return data.teachers.filter((t) => ids.has(t.id)).map((t) => t.id);
}

/** Leest wat de browser stuurt; collega's die niet bestaan en uren buiten de dagindeling worden geweigerd. */
export function cleanMeetingPlan(data: SchoolData, input: unknown): Clean<MeetingPlan> {
  if (!input || typeof input !== "object") return { ok: false, error: "Het overleg kon niet gelezen worden." };
  const raw = (input as Record<string, unknown>).meetings;
  const list = Array.isArray(raw) ? raw : [];
  if (list.length > MAX_MEETINGS) return { ok: false, error: `Hoogstens ${MAX_MEETINGS} overlegmomenten.` };
  const staff = new Set(data.teachers.map((t) => t.id));
  const meetings: Meeting[] = [];
  for (const entry of list) {
    const m = (entry ?? {}) as Record<string, unknown>;
    const id = typeof m.id === "string" ? m.id.trim() : "";
    const name = typeof m.name === "string" ? m.name.trim() : "";
    if (!id || id.length > 64 || meetings.some((x) => x.id === id)) return { ok: false, error: "Een overleg heeft geen geldige sleutel." };
    if (!name || name.length > NAME_MAX) return { ok: false, error: `Geef elk overleg een naam van hoogstens ${NAME_MAX} tekens.` };
    const kind: MeetingKind = m.kind === "permanentie" ? "permanentie" : "overleg";
    const staffIds = [...new Set((Array.isArray(m.staffIds) ? m.staffIds : []).filter((s): s is string => typeof s === "string"))];
    if (staffIds.some((s) => !staff.has(s))) return { ok: false, error: `Een collega van ${name} bestaat niet meer.` };
    if (kind === "permanentie" && staffIds.length !== 1) return { ok: false, error: `${name}: permanentie is voor één collega.` };
    if (kind === "overleg" && (staffIds.length < 2 || staffIds.length > MAX_STAFF)) return { ok: false, error: `${name}: kies 2 tot ${MAX_STAFF} collega's.` };
    const most = maxSessions({ kind });
    const sessions = typeof m.sessions === "number" && Number.isInteger(m.sessions) ? m.sessions : 0;
    if (sessions < 1 || sessions > most) return { ok: false, error: `${name}: 1 tot ${most} lesuren per week.` };
    const slots: Slot[] = [];
    for (const s of Array.isArray(m.slots) ? m.slots : []) {
      const r = (s ?? {}) as Record<string, unknown>;
      const day = typeof r.day === "number" && Number.isInteger(r.day) ? r.day : -1;
      const period = typeof r.period === "number" && Number.isInteger(r.period) ? r.period : -1;
      if (day < 0 || day >= data.grid.days.length || period < 0 || period >= data.grid.periods.length) continue;
      if (data.grid.closed.some((c) => c.day === day && c.period === period)) continue;
      if (slots.some((x) => x.day === day && x.period === period) || slots.length >= sessions) continue;
      slots.push({ day, period });
    }
    meetings.push(kind === "permanentie" ? { id, kind, name, staffIds, sessions, slots } : { id, name, staffIds, sessions, slots });
  }
  return { ok: true, value: { meetings } };
}

/** Na het verwijderen van collega's of het wijzigen van de dagindeling: wat niet meer bestaat, valt weg. */
export function pruneMeetingPlan(data: Pick<SchoolData, "teachers" | "grid">, plan: MeetingPlan): MeetingPlan {
  return {
    meetings: plan.meetings
      .map((m) => ({
        ...m,
        staffIds: m.staffIds.filter((id) => data.teachers.some((t) => t.id === id)),
        slots: m.slots.filter((s) => s.day < data.grid.days.length && s.period < data.grid.periods.length && !data.grid.closed.some((c) => sameSlot(c, s))),
      }))
      .filter((m) => m.staffIds.length > 0),
  };
}

/** Wie op een datum overleg heeft, als "personeelslid@lesuur": zo krijgen ze geen vervanging voorgesteld. */
export function meetingBusy(data: SchoolData, plan: MeetingPlan | null, date: string): Set<string> {
  const busy = new Set<string>();
  for (const { meeting, period } of meetingsOn(data, plan, date)) if (!isStandby(meeting)) for (const id of meeting.staffIds) busy.add(`${id}@${period}`);
  return busy;
}

/** Wie op een datum permanentie heeft, als "personeelslid@lesuur": die krijgen eerst een vervanging voorgesteld. */
export function standbyOn(data: SchoolData, plan: MeetingPlan | null, date: string): Set<string> {
  const out = new Set<string>();
  for (const { meeting, period } of meetingsOn(data, plan, date)) if (isStandby(meeting)) for (const id of meeting.staffIds) out.add(`${id}@${period}`);
  return out;
}

/** Hoeveel collega's op elk lesuur van de week permanentie hebben ("dag-lesuur"). */
export function standbyCoverage(plan: MeetingPlan): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of plan.meetings) if (isStandby(m)) for (const s of m.slots) out.set(`${s.day}-${s.period}`, [...(out.get(`${s.day}-${s.period}`) ?? []), ...m.staffIds]);
  return out;
}

/**
 * Verdeelt de permanenties die nog uren tekortkomen over uren waarop die collega vrij is, telkens het best passende
 * uur (verspreid over de week en de lesuren). Wie het minst keuze heeft, komt eerst. Gekozen uren blijven staan.
 */
export function planStandby(data: SchoolData, placements: Placement[], care: CarePlan | null, plan: MeetingPlan): MeetingPlan {
  let next = plan;
  for (let guard = 0; guard < 500; guard++) {
    const open = next.meetings
      .filter((m) => isStandby(m) && m.slots.length < m.sessions)
      .map((m) => ({ m, options: meetingOptions(data, placements, care, next, m).filter((o) => o.blockers.length === 0 && !m.slots.some((s) => sameSlot(s, o))) }))
      .filter((x) => x.options.length > 0)
      .sort((a, b) => a.options.length - b.options.length || a.m.name.localeCompare(b.m.name, "nl"));
    if (open.length === 0) break;
    const { m, options } = open[0];
    const pick = { day: options[0].day, period: options[0].period };
    next = { meetings: next.meetings.map((x) => (x.id === m.id ? { ...x, slots: [...x.slots, pick] } : x)) };
  }
  return next;
}
