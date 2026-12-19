// Klassenraden: na elk rapport bespreken alle leerkrachten van een klas samen hoe het met de leerlingen
// gaat. Elke leerkracht van de klas moet erbij zijn, dus twee klassenraden met een gemeenschappelijke
// leerkracht kunnen niet tegelijk. Roostr verdeelt de klassenraden over de momenten die de school
// kiest (bv. drie namiddagen van 13.00 tot 17.00 uur), zodat niemand op twee plaatsen tegelijk moet
// zijn, zo weinig mogelijk leerkrachten moeten wachten tussen hun klassenraden en zo weinig mogelijk
// leerkrachten een extra namiddag moeten komen.
import { z } from "zod";
import { longDate } from "./holidays";
import type { SchoolData } from "./school-schema";

/** Een moment waarop klassenraden plaatsvinden: een datum met een begin- en einduur ("13:00"). */
export type CouncilSession = { id: string; date: string; start: string; end: string };

/** Een klassenraad op een plaats in een moment: `index` 0 is de eerste klassenraad van dat moment. */
export type CouncilSlot = { classId: string; sessionId: string; index: number };

export type CouncilPlan = {
  name: string;
  // Hoe lang één klassenraad duurt, in minuten.
  minutes: number;
  // Hoeveel klassenraden er tegelijk kunnen (er zijn zoveel lokalen en voorzitters).
  parallel: number;
  sessions: CouncilSession[];
  // Welke klassen een klassenraad krijgen; null: alle klassen met lessen.
  classIds: string[] | null;
  slots: CouncilSlot[];
};

export const MAX_SESSIONS = 20;
export const MAX_PARALLEL = 6;

export const emptyCouncilPlan = (): CouncilPlan => ({ name: "Klassenraden", minutes: 30, parallel: 1, sessions: [], classIds: null, slots: [] });

type Data = Pick<SchoolData, "classes" | "lessons" | "teachers">;

// ── Tijden ──────────────────────────────────────────────────────────────────

const minutesOf = (time: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
};

const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "13:30" -> "13.30", zoals op een Vlaamse uitnodiging. */
export const clock = (time: string) => time.replace(":", ".").replace(/^0(\d)/, "$1");

/** Hoeveel klassenraden er na elkaar passen in een moment. */
export function slotCount(session: Pick<CouncilSession, "start" | "end">, minutes: number): number {
  const a = minutesOf(session.start);
  const b = minutesOf(session.end);
  if (a === null || b === null || b <= a || minutes <= 0) return 0;
  return Math.floor((b - a) / minutes);
}

/** Begin- en einduur van de klassenraad op plaats `index` van een moment. */
export function slotTime(session: Pick<CouncilSession, "start">, minutes: number, index: number): { start: string; end: string } {
  const a = minutesOf(session.start) ?? 0;
  return { start: timeOf(a + index * minutes), end: timeOf(a + (index + 1) * minutes) };
}

/** "dinsdag 22 juni 2027, 13.00 tot 17.00 uur" */
export const sessionLabel = (s: CouncilSession) => `${longDate(s.date)}, ${clock(s.start)} tot ${clock(s.end)} uur`;

/** De momenten op datum en uur gesorteerd. */
export const sortedSessions = (plan: Pick<CouncilPlan, "sessions">) =>
  [...plan.sessions].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));

// ── Wie zit in welke klassenraad ────────────────────────────────────────────

/** De klassen die een klassenraad krijgen: gekozen klassen, of alle klassen die lessen hebben. */
export function councilClasses(data: Data, plan: Pick<CouncilPlan, "classIds">): Data["classes"] {
  const withLessons = new Set(data.lessons.flatMap((l) => l.class_ids));
  const chosen = plan.classIds ? new Set(plan.classIds) : null;
  return data.classes.filter((c) => (chosen ? chosen.has(c.id) : withLessons.has(c.id)));
}

/** Iedereen die les geeft aan de klas (ook een begeleider die mee in de klas staat), op naam gesorteerd. */
export function councilMembers(data: Data, classId: string): string[] {
  const ids = new Set(data.lessons.filter((l) => l.class_ids.includes(classId)).flatMap((l) => l.teacher_ids));
  const name = new Map(data.teachers.map((t) => [t.id, t.name]));
  return [...ids].filter((id) => name.has(id)).sort((a, b) => name.get(a)!.localeCompare(name.get(b)!, "nl"));
}

const key = (sessionId: string, index: number) => `${sessionId}#${index}`;

// ── Kost: wachten en extra momenten ─────────────────────────────────────────

// Een leerkracht die een moment moet komen, kost evenveel als acht klassenraden wachten.
const COME = 8;

/** De kost van één leerkracht: per moment waarop die moet komen COME, plus elke klassenraad wachten ertussen. */
function teacherCost(indexesBySession: Map<string, number[]>): number {
  let cost = 0;
  for (const list of indexesBySession.values()) {
    if (list.length === 0) continue;
    cost += COME + (Math.max(...list) - Math.min(...list) + 1 - list.length);
  }
  return cost;
}

type State = {
  slotOf: Map<string, { sessionId: string; index: number }>;
  bySlot: Map<string, string[]>; // sleutel -> klassen
  busy: Map<string, Set<string>>; // sleutel -> leerkrachten
  teacherSlots: Map<string, Map<string, number[]>>; // leerkracht -> moment -> plaatsen
};

function emptyState(): State {
  return { slotOf: new Map(), bySlot: new Map(), busy: new Map(), teacherSlots: new Map() };
}

function place(state: State, members: Map<string, string[]>, classId: string, sessionId: string, index: number) {
  const k = key(sessionId, index);
  state.slotOf.set(classId, { sessionId, index });
  state.bySlot.set(k, [...(state.bySlot.get(k) ?? []), classId]);
  const busy = state.busy.get(k) ?? new Set<string>();
  for (const t of members.get(classId) ?? []) {
    busy.add(t);
    const bySession = state.teacherSlots.get(t) ?? new Map<string, number[]>();
    bySession.set(sessionId, [...(bySession.get(sessionId) ?? []), index]);
    state.teacherSlots.set(t, bySession);
  }
  state.busy.set(k, busy);
}

function unplace(state: State, members: Map<string, string[]>, classId: string) {
  const at = state.slotOf.get(classId);
  if (!at) return;
  const k = key(at.sessionId, at.index);
  state.slotOf.delete(classId);
  state.bySlot.set(k, (state.bySlot.get(k) ?? []).filter((c) => c !== classId));
  const busy = state.busy.get(k);
  for (const t of members.get(classId) ?? []) {
    busy?.delete(t);
    const list = state.teacherSlots.get(t)?.get(at.sessionId) ?? [];
    const i = list.indexOf(at.index);
    if (i >= 0) list.splice(i, 1);
  }
}

/** Wat het kost om deze klas op deze plaats te zetten (de klas staat nog nergens). */
function addCost(state: State, members: Map<string, string[]>, classId: string, sessionId: string, index: number): number {
  let cost = 0;
  for (const t of members.get(classId) ?? []) {
    const bySession = state.teacherSlots.get(t) ?? new Map<string, number[]>();
    const before = teacherCost(new Map([[sessionId, bySession.get(sessionId) ?? []]]));
    const after = teacherCost(new Map([[sessionId, [...(bySession.get(sessionId) ?? []), index]]]));
    cost += after - before;
  }
  return cost;
}

function fits(state: State, members: Map<string, string[]>, parallel: number, classId: string, sessionId: string, index: number) {
  const k = key(sessionId, index);
  if ((state.bySlot.get(k)?.length ?? 0) >= parallel) return false;
  const busy = state.busy.get(k);
  return !(members.get(classId) ?? []).some((t) => busy?.has(t));
}

export type CouncilResult = { slots: CouncilSlot[]; unplaced: string[] };

/**
 * Verdeelt de klassenraden. Eerst de klassen met de meeste leerkrachten (die zijn het moeilijkst te
 * plaatsen), telkens op de plaats die het minst wachten en het minst extra momenten kost. Daarna
 * verschuift Roostr klassen zolang dat het voor de leerkrachten beter maakt. Vastgezette klassen
 * (`keep`) blijven waar ze staan.
 */
export function planCouncils(data: Data, plan: CouncilPlan, keep: string[] = []): CouncilResult {
  const classes = councilClasses(data, plan);
  const members = new Map(classes.map((c) => [c.id, councilMembers(data, c.id)]));
  const sessions = sortedSessions(plan);
  const places = sessions.flatMap((s) => Array.from({ length: slotCount(s, plan.minutes) }, (_, index) => ({ sessionId: s.id, index })));
  const parallel = Math.max(1, Math.min(MAX_PARALLEL, plan.parallel));
  const state = emptyState();

  const kept = new Set(keep);
  for (const s of plan.slots) {
    if (!kept.has(s.classId) || !members.has(s.classId)) continue;
    if (!places.some((p) => p.sessionId === s.sessionId && p.index === s.index)) continue;
    if (fits(state, members, parallel, s.classId, s.sessionId, s.index)) place(state, members, s.classId, s.sessionId, s.index);
  }

  const order = classes
    .filter((c) => !state.slotOf.has(c.id))
    .sort((a, b) => members.get(b.id)!.length - members.get(a.id)!.length || a.name.localeCompare(b.name, "nl"));
  // Hoeveel plaatsen er in elk moment nog vrij zijn: bij gelijke kost gaat een klas naar het moment
  // met de meeste ruimte, zodat de klassen van dezelfde leerkrachten samen in één moment passen.
  const room = (sessionId: string) =>
    places.filter((p) => p.sessionId === sessionId).reduce((n, p) => n + parallel - (state.bySlot.get(key(p.sessionId, p.index))?.length ?? 0), 0);
  const bestPlace = (classId: string, skip?: string) => {
    let best: { sessionId: string; index: number; cost: number; room: number } | null = null;
    for (const p of places) {
      if (p.sessionId === skip || !fits(state, members, parallel, classId, p.sessionId, p.index)) continue;
      const cost = addCost(state, members, classId, p.sessionId, p.index);
      if (best && cost > best.cost) continue;
      const free = room(p.sessionId);
      if (!best || cost < best.cost || free > best.room) best = { ...p, cost, room: free };
    }
    return best;
  };
  const unplaced: string[] = [];
  for (const c of order) {
    const best = bestPlace(c.id);
    if (best) place(state, members, c.id, best.sessionId, best.index);
    else unplaced.push(c.id);
  }
  const total = () => {
    let cost = 0;
    for (const bySession of state.teacherSlots.values()) cost += teacherCost(bySession);
    return cost;
  };

  // Verbeteren: een klas verplaatsen naar een plaats die minder kost.
  const movable = classes.filter((c) => !kept.has(c.id) && state.slotOf.has(c.id)).map((c) => c.id);
  for (let round = 0; round < 20; round++) {
    let better = false;
    for (const classId of movable) {
      const at = state.slotOf.get(classId)!;
      unplace(state, members, classId);
      const now = addCost(state, members, classId, at.sessionId, at.index);
      let best = { ...at, cost: now };
      for (const p of places) {
        if (!fits(state, members, parallel, classId, p.sessionId, p.index)) continue;
        const cost = addCost(state, members, classId, p.sessionId, p.index);
        if (cost < best.cost) best = { ...p, cost };
      }
      place(state, members, classId, best.sessionId, best.index);
      if (best.sessionId !== at.sessionId || best.index !== at.index) better = true;
    }
    // Een heel moment leegmaken: past alles van dat moment ergens anders, en moeten er dan minder mensen komen?
    for (const session of sessions) {
      const moving = movable.filter((id) => state.slotOf.get(id)?.sessionId === session.id);
      if (moving.length === 0) continue;
      const before = total();
      const was = moving.map((id) => ({ id, ...state.slotOf.get(id)! }));
      for (const id of moving) unplace(state, members, id);
      let all = true;
      for (const id of moving) {
        const best = bestPlace(id, session.id);
        if (!best) {
          all = false;
          break;
        }
        place(state, members, id, best.sessionId, best.index);
      }
      if (all && total() < before) {
        better = true;
        continue;
      }
      for (const id of moving) unplace(state, members, id);
      for (const w of was) place(state, members, w.id, w.sessionId, w.index);
    }
    if (!better) break;
  }

  const slots = classes.flatMap((c) => {
    const at = state.slotOf.get(c.id);
    return at ? [{ classId: c.id, ...at }] : [];
  });
  return { slots, unplaced };
}

// ── Nakijken ────────────────────────────────────────────────────────────────

export type CouncilIssue = { classIds: string[]; text: string };

/** Wat er niet klopt: een leerkracht in twee klassenraden tegelijk, te veel tegelijk, een klas zonder plaats. */
export function councilIssues(data: Data, plan: CouncilPlan): CouncilIssue[] {
  const classes = councilClasses(data, plan);
  const className = new Map(data.classes.map((c) => [c.id, c.name]));
  const teacherName = new Map(data.teachers.map((t) => [t.id, t.name]));
  const sessions = new Map(plan.sessions.map((s) => [s.id, s]));
  const issues: CouncilIssue[] = [];
  const bySlot = new Map<string, string[]>();
  for (const s of plan.slots) {
    const session = sessions.get(s.sessionId);
    if (!session || s.index >= slotCount(session, plan.minutes)) {
      issues.push({ classIds: [s.classId], text: `De klassenraad van ${className.get(s.classId) ?? "?"} valt buiten de gekozen momenten.` });
      continue;
    }
    bySlot.set(key(s.sessionId, s.index), [...(bySlot.get(key(s.sessionId, s.index)) ?? []), s.classId]);
  }
  for (const [k, ids] of bySlot) {
    const [sessionId, index] = k.split("#");
    const session = sessions.get(sessionId)!;
    const when = `${longDate(session.date)} om ${clock(slotTime(session, plan.minutes, Number(index)).start)} uur`;
    if (ids.length > plan.parallel) {
      issues.push({ classIds: ids, text: `${when} staan ${ids.length} klassenraden tegelijk, er kunnen er ${plan.parallel}.` });
    }
    const seen = new Map<string, string>();
    for (const classId of ids) {
      for (const t of councilMembers(data, classId)) {
        const other = seen.get(t);
        if (other) issues.push({ classIds: [other, classId], text: `${teacherName.get(t)} moet ${when} in de klassenraad van ${className.get(other)} en van ${className.get(classId)} zijn.` });
        else seen.set(t, classId);
      }
    }
  }
  const placed = new Set(plan.slots.map((s) => s.classId));
  const missing = classes.filter((c) => !placed.has(c.id));
  if (missing.length > 0 && plan.slots.length > 0) {
    issues.push({ classIds: missing.map((c) => c.id), text: `Nog geen plaats voor ${missing.map((c) => c.name).join(", ")}.` });
  }
  return issues;
}

/** Hoeveel plaatsen er zijn en hoeveel klassenraden er nodig zijn. */
export function councilCapacity(data: Data, plan: CouncilPlan): { places: number; needed: number } {
  const places = plan.sessions.reduce((n, s) => n + slotCount(s, plan.minutes), 0) * Math.max(1, plan.parallel);
  return { places, needed: councilClasses(data, plan).length };
}

// ── Per leerkracht ──────────────────────────────────────────────────────────

export type TeacherCouncilDay = {
  session: CouncilSession;
  councils: { classId: string; start: string; end: string }[];
  // Hoeveel klassenraden de leerkracht tussendoor moet wachten.
  waiting: number;
};

/** De klassenraden van een leerkracht, per moment, met hoe lang die tussendoor moet wachten. */
export function teacherCouncils(data: Data, plan: CouncilPlan, teacherId: string): TeacherCouncilDay[] {
  const out: TeacherCouncilDay[] = [];
  for (const session of sortedSessions(plan)) {
    const mine = plan.slots
      .filter((s) => s.sessionId === session.id && councilMembers(data, s.classId).includes(teacherId))
      .sort((a, b) => a.index - b.index);
    if (mine.length === 0) continue;
    const indexes = mine.map((s) => s.index);
    out.push({
      session,
      councils: mine.map((s) => ({ classId: s.classId, ...slotTime(session, plan.minutes, s.index) })),
      waiting: Math.max(...indexes) - Math.min(...indexes) + 1 - new Set(indexes).size,
    });
  }
  return out;
}

/** Samen voor alle leerkrachten: hoeveel momenten ze moeten komen en hoeveel klassenraden ze wachten. */
export function councilTotals(data: Data, plan: CouncilPlan): { visits: number; waiting: number } {
  let visits = 0;
  let waiting = 0;
  for (const t of data.teachers) {
    for (const day of teacherCouncils(data, plan, t.id)) {
      visits++;
      waiting += day.waiting;
    }
  }
  return { visits, waiting };
}

// ── Bewaren ─────────────────────────────────────────────────────────────────

const time = z.string().regex(/^\d{2}:\d{2}$/).refine((t) => minutesOf(t) !== null, "Geen geldig uur.");

const planSchema = z.object({
  name: z.string().trim().max(80),
  minutes: z.number().int().min(10).max(180),
  parallel: z.number().int().min(1).max(MAX_PARALLEL),
  sessions: z
    .array(
      z
        .object({ id: z.string().min(1).max(40), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: time, end: time })
        .refine((s) => s.start < s.end, "Een moment eindigt niet vóór het begint."),
    )
    .max(MAX_SESSIONS),
  classIds: z.array(z.string()).max(500).nullable(),
  slots: z.array(z.object({ classId: z.string(), sessionId: z.string(), index: z.number().int().min(0).max(200) })).max(500),
});

/**
 * Kijkt een plan na voor het bewaard wordt: bestaande klassen, momenten en plaatsen, één plaats per klas.
 * Wat niet meer bestaat (een verwijderde klas) valt weg; een leerkracht in twee klassenraden tegelijk
 * mag wel bewaard worden, het scherm waarschuwt ervoor.
 */
export function cleanCouncilPlan(data: Data, input: unknown): { ok: true; value: CouncilPlan } | { ok: false; error: string } {
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Het plan voor de klassenraden is niet geldig." };
  const plan = parsed.data;
  const ids = new Set(plan.sessions.map((s) => s.id));
  if (ids.size !== plan.sessions.length) return { ok: false, error: "Twee momenten hebben dezelfde sleutel." };
  const classIds = new Set(data.classes.map((c) => c.id));
  const sessions = new Map(plan.sessions.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const slots = plan.slots.filter((s) => {
    const session = sessions.get(s.sessionId);
    if (!classIds.has(s.classId) || !session || s.index >= slotCount(session, plan.minutes) || seen.has(s.classId)) return false;
    seen.add(s.classId);
    return true;
  });
  const chosen = plan.classIds ? [...new Set(plan.classIds.filter((id) => classIds.has(id)))] : null;
  return { ok: true, value: { ...plan, name: plan.name || "Klassenraden", classIds: chosen, slots } };
}

/** Na een verwijderde klas of een gewijzigde lessentabel: alleen wat nog bestaat. */
export function pruneCouncilPlan(data: Data, plan: CouncilPlan): CouncilPlan {
  const result = cleanCouncilPlan(data, plan);
  return result.ok ? result.value : emptyCouncilPlan();
}

/** De klassenraden van een leerkracht op een datum (voor Mijn dag). */
export function councilsOn(data: Data, plan: CouncilPlan, teacherId: string, date: string) {
  return teacherCouncils(data, plan, teacherId).filter((d) => d.session.date === date);
}
