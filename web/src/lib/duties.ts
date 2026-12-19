// Toezichten: wie houdt toezicht op de speelplaats, in de refter of aan de schoolpoort tijdens
// de pauzes en voor de eerste les? Roostr verdeelt ze eerlijk over wie die dag op school is,
// liefst over wie vlak voor of na de pauze lesgeeft.
import type { SchoolData } from "./school-schema";
import { cleanCovers, type GapCover } from "./gap-cover";
import type { Placement, Teacher } from "./types";

/**
 * Een pauze op een dag: na lesuur `after` (0 = na het eerste lesuur), -1 voor de eerste les, of END_OF_DAY na de
 * laatste les van die dag (bv. aan de bus).
 */
export type BreakRef = { day: number; after: number };

/** `after` van het toezicht na de laatste les van de dag; het echte lesuur geeft `lastOpenPeriod`. */
export const END_OF_DAY = 99;

/** Een plaats waar toezicht nodig is, met het aantal volwassenen per pauze. */
export type DutyPost = {
  id: string;
  name: string;
  needed: number;
  // Op welke pauzes er toezicht nodig is. Leeg: op alle pauzes van de school.
  breaks: BreakRef[];
};

/** Wie op een pauze op een plaats toezicht houdt. */
export type DutyAssignment = BreakRef & { postId: string; teacherIds: string[] };

// covers: wie een klas opvangt op een springuur (zie gap-cover.ts).
export type DutyPlan = { posts: DutyPost[]; assignments: DutyAssignment[]; covers?: GapCover[] };

export const emptyPlan = (): DutyPlan => ({ posts: [], assignments: [] });

export const MAX_POSTS = 20;
export const MAX_NEEDED = 6;

type Grid = Pick<SchoolData["grid"], "days" | "periods" | "closed" | "breaks_after" | "lunch_after">;

const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

/** "Voor de eerste les", "Middagpauze" of "Pauze na het 2de lesuur". */
export function breakName(grid: Pick<Grid, "lunch_after">, after: number): string {
  if (after < 0) return "Voor de eerste les";
  if (after === END_OF_DAY) return "Na de laatste les";
  if (after === grid.lunch_after) return "Middagpauze";
  return `Pauze na het ${ord(after + 1)} lesuur`;
}

const open = (grid: Grid, day: number, period: number) =>
  period >= 0 && period < grid.periods.length && !grid.closed.some((s) => s.day === day && s.period === period);

/** Het laatste lesuur van een dag dat niet dicht is (-1 als de school die dag dicht is). */
export function lastOpenPeriod(grid: Pick<Grid, "periods" | "closed">, day: number): number {
  for (let p = grid.periods.length - 1; p >= 0; p--) if (!grid.closed.some((s) => s.day === day && s.period === p)) return p;
  return -1;
}

/** Na welk lesuur de pauze echt valt: voor het toezicht na de laatste les is dat het laatste lesuur van die dag. */
export const breakAfter = (grid: Pick<Grid, "periods" | "closed">, brk: BreakRef): number => (brk.after === END_OF_DAY ? lastOpenPeriod(grid, brk.day) : brk.after);

/** Het lesuur dat op een datum les moet hebben, wil het toezicht nodig zijn: het lesuur erna, of het laatste lesuur. */
export const breakNeedsPeriod = (grid: Pick<Grid, "periods" | "closed">, brk: BreakRef): number =>
  brk.after === END_OF_DAY ? Math.max(0, lastOpenPeriod(grid, brk.day)) : Math.max(0, brk.after + 1);

/**
 * Alle pauzes van de school, dag per dag: voor de eerste les, de korte pauzes, de middagpauze en na de laatste les.
 * Een pauze telt alleen als er erna nog les is (op woensdag na de middag is er geen middagpauze).
 */
export function breaksOf(grid: Grid): BreakRef[] {
  return [...regularBreaks(grid), ...grid.days.flatMap((_, day) => (lastOpenPeriod(grid, day) >= 0 ? [{ day, after: END_OF_DAY }] : []))].sort(
    (a, b) => a.day - b.day || a.after - b.after,
  );
}

/** De pauzes zonder het toezicht na de laatste les: dat zijn "alle pauzes" van een plaats zonder keuze. */
export function regularBreaks(grid: Grid): BreakRef[] {
  const afters = [-1, ...new Set([...(grid.breaks_after ?? []), ...(grid.lunch_after !== undefined ? [grid.lunch_after] : [])])].sort((a, b) => a - b);
  const out: BreakRef[] = [];
  grid.days.forEach((_, day) => {
    for (const after of afters) {
      if (after >= grid.periods.length - 1) continue;
      const firstOpen = grid.periods.findIndex((_, p) => open(grid, day, p));
      if (after < 0 ? firstOpen === -1 : !open(grid, day, after) || !open(grid, day, after + 1)) continue;
      out.push({ day, after });
    }
  });
  return out;
}

export const sameBreak = (a: BreakRef, b: BreakRef) => a.day === b.day && a.after === b.after;

/** De pauzes waarop deze plaats toezicht nodig heeft. */
export function breaksOfPost(grid: Grid, post: DutyPost): BreakRef[] {
  if (post.breaks.length === 0) return regularBreaks(grid);
  return breaksOf(grid).filter((b) => post.breaks.some((x) => sameBreak(x, b)));
}

/** De pauzes van een plaats na een vinkje aan of uit: precies de gewone pauzes is weer "alle pauzes" (leeg). */
export function toggledBreaks(grid: Grid, post: DutyPost, brk: BreakRef): BreakRef[] | null {
  const current = breaksOfPost(grid, post);
  const has = current.some((b) => sameBreak(b, brk));
  const next = has ? current.filter((b) => !sameBreak(b, brk)) : [...current, brk];
  if (next.length === 0) return null;
  const regular = regularBreaks(grid);
  const same = next.length === regular.length && regular.every((r) => next.some((b) => sameBreak(b, r)));
  return same ? [] : next;
}

/** De lesuren die elke leerkracht op een dag geeft (over week A en B samen). */
export function periodsByTeacher(data: Pick<SchoolData, "lessons">, placements: Placement[], day: number): Map<string, number[]> {
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const out = new Map<string, number[]>();
  for (const p of placements) {
    if (p.day !== day) continue;
    for (const t of lessons.get(p.lesson_id)?.teacher_ids ?? []) out.set(t, [...(out.get(t) ?? []), p.period]);
  }
  return out;
}

/** Lesuren per week van elke leerkracht in het rooster: daarop is de eerlijke verdeling gebaseerd. */
export function teachingHours(data: Pick<SchoolData, "lessons">, placements: Placement[]): Map<string, number> {
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const out = new Map<string, number>();
  for (const p of placements) {
    const lesson = lessons.get(p.lesson_id);
    // Een les die maar om de twee weken staat, telt voor de helft.
    const weight = lesson?.week ? 0.5 : 1;
    for (const t of lesson?.teacher_ids ?? []) out.set(t, (out.get(t) ?? 0) + weight);
  }
  return out;
}

export type DutyCandidate = { teacher: Teacher; score: number; reasons: string[]; count: number; share: number };

/**
 * Wie kan op deze pauze toezicht houden: die dag op school, niet onbeschikbaar rond de pauze en
 * niet al ergens anders op dezelfde pauze. Bovenaan wie vlak voor of na de pauze lesgeeft en wie
 * nog weinig toezichten heeft tegenover zijn of haar lesuren.
 */
export function dutyCandidates(data: SchoolData, placements: Placement[], plan: DutyPlan, brk: BreakRef, postId: string): DutyCandidate[] {
  const periods = periodsByTeacher(data, placements, brk.day);
  const hours = teachingHours(data, placements);
  const counts = dutyCounts(plan);
  const totalHours = [...hours.values()].reduce((a, b) => a + b, 0) || 1;
  const totalDuties = totalNeeded(data, plan);
  const elsewhere = new Set(plan.assignments.filter((a) => sameBreak(a, brk) && a.postId !== postId).flatMap((a) => a.teacherIds));
  const sameDay = dutyCountsOnDay(plan, brk.day);
  const out: DutyCandidate[] = [];
  for (const teacher of data.teachers) {
    const mine = periods.get(teacher.id) ?? [];
    if (mine.length === 0 || elsewhere.has(teacher.id)) continue;
    const end = brk.after === END_OF_DAY;
    const at = breakAfter(data.grid, brk);
    const around = (end ? [at] : [at, at + 1]).filter((p) => p >= 0);
    if (around.length > 0 && around.every((p) => teacher.unavailable.some((s) => s.day === brk.day && s.period === p))) continue;
    const before = mine.some((p) => p === at);
    const after = !end && mine.some((p) => p === at + 1);
    const insideDay = mine.some((p) => p <= at) && mine.some((p) => p > at);
    const reasons: string[] = [];
    let score = 0;
    if (before && after) {
      score += 4;
      reasons.push("geeft les voor en na de pauze");
    } else if (before || after) {
      score += 3;
      reasons.push(end ? "geeft het laatste lesuur" : before ? "geeft les voor de pauze" : "geeft les na de pauze");
    } else if (insideDay) {
      score += 1;
      reasons.push("is dan op school");
    } else {
      score -= 3;
      reasons.push(at < mine[0] ? "begint later" : "is al klaar");
    }
    const count = counts.get(teacher.id) ?? 0;
    const share = ((hours.get(teacher.id) ?? 0) / totalHours) * totalDuties;
    // Wie onder zijn of haar deel zit, schuift op; wie erboven zit, zakt.
    score += Math.max(-4, Math.min(4, (share - count) * 1.5));
    const today = sameDay.get(teacher.id) ?? 0;
    if (today > 0) {
      score -= 3 * today;
      reasons.push(today === 1 ? "heeft die dag al een toezicht" : `heeft die dag al ${today} toezichten`);
    }
    reasons.push(`${count} van ongeveer ${Math.round(share)} toezichten`);
    out.push({ teacher, score, reasons, count, share });
  }
  return out.sort((a, b) => b.score - a.score || a.count - b.count || a.teacher.name.localeCompare(b.teacher.name, "nl"));
}

/** Hoeveel toezichten iedereen in de week heeft. */
export function dutyCounts(plan: DutyPlan): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of plan.assignments) for (const t of a.teacherIds) out.set(t, (out.get(t) ?? 0) + 1);
  return out;
}

function dutyCountsOnDay(plan: DutyPlan, day: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of plan.assignments) if (a.day === day) for (const t of a.teacherIds) out.set(t, (out.get(t) ?? 0) + 1);
  return out;
}

/** Hoeveel toezichten de school in een week nodig heeft. */
export function totalNeeded(data: Pick<SchoolData, "grid">, plan: DutyPlan): number {
  return plan.posts.reduce((sum, post) => sum + post.needed * breaksOfPost(data.grid, post).length, 0);
}

/** De toewijzing voor een plaats op een pauze, of een lege. */
export function assignmentAt(plan: DutyPlan, postId: string, brk: BreakRef): DutyAssignment {
  return plan.assignments.find((a) => a.postId === postId && sameBreak(a, brk)) ?? { postId, ...brk, teacherIds: [] };
}

/** Zet wie op een plaats en pauze staat; een lege toewijzing verdwijnt. */
export function setAssignment(plan: DutyPlan, postId: string, brk: BreakRef, teacherIds: string[]): DutyPlan {
  const rest = plan.assignments.filter((a) => !(a.postId === postId && sameBreak(a, brk)));
  const ids = [...new Set(teacherIds.filter(Boolean))];
  return { ...plan, assignments: ids.length ? [...rest, { postId, ...brk, teacherIds: ids }] : rest };
}

/**
 * Vult elke open plek met de beste kandidaat, pauze per pauze, zodat iedereen ongeveer evenveel
 * toezichten heeft als zijn of haar deel van de lesuren. Wat al ingevuld is, blijft staan.
 */
export function distributeDuties(data: SchoolData, placements: Placement[], plan: DutyPlan): DutyPlan {
  let next = { ...plan, assignments: plan.assignments.filter((a) => plan.posts.some((p) => p.id === a.postId)) };
  // Eerst de pauzes met de minste kandidaten, zodat die niet leeg blijven.
  const slots = plan.posts.flatMap((post) => breaksOfPost(data.grid, post).map((brk) => ({ post, brk })));
  const order = slots
    .map((s) => ({ ...s, options: dutyCandidates(data, placements, next, s.brk, s.post.id).length }))
    .sort((a, b) => a.options - b.options || a.brk.day - b.brk.day || a.brk.after - b.brk.after);
  for (const { post, brk } of order) {
    for (let i = assignmentAt(next, post.id, brk).teacherIds.length; i < post.needed; i++) {
      const current = assignmentAt(next, post.id, brk).teacherIds;
      const best = dutyCandidates(data, placements, next, brk, post.id).find((c) => !current.includes(c.teacher.id));
      if (!best) break;
      next = setAssignment(next, post.id, brk, [...current, best.teacher.id]);
    }
  }
  return next;
}

/** Problemen per toewijzing: niet op school, al op een andere plaats, of te weinig mensen. */
export function dutyIssues(data: SchoolData, placements: Placement[], plan: DutyPlan): { postId: string; brk: BreakRef; text: string }[] {
  const out: { postId: string; brk: BreakRef; text: string }[] = [];
  const name = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "Iemand";
  for (const post of plan.posts) {
    for (const brk of breaksOfPost(data.grid, post)) {
      const ids = assignmentAt(plan, post.id, brk).teacherIds;
      const periods = periodsByTeacher(data, placements, brk.day);
      for (const id of ids) {
        if (!(periods.get(id)?.length)) out.push({ postId: post.id, brk, text: `${name(id)} heeft die dag geen les.` });
        const twice = plan.assignments.some((a) => sameBreak(a, brk) && a.postId !== post.id && a.teacherIds.includes(id));
        if (twice) out.push({ postId: post.id, brk, text: `${name(id)} staat dan ook op een andere plaats.` });
      }
      if (ids.length < post.needed) out.push({ postId: post.id, brk, text: ids.length === 0 ? "Nog niemand." : `Nog ${post.needed - ids.length} nodig.` });
    }
  }
  return out;
}

/** De toezichten van één leerkracht, in de volgorde van de week. */
export function dutiesOf(plan: DutyPlan, teacherId: string): DutyAssignment[] {
  return plan.assignments.filter((a) => a.teacherIds.includes(teacherId)).sort((a, b) => a.day - b.day || a.after - b.after);
}

type Clean<T> = { ok: true; value: T } | { ok: false; error: string };

/** Leest wat de browser stuurt en controleert het tegen de gegevens van de school. */
export function cleanDutyPlan(data: SchoolData, input: unknown): Clean<DutyPlan> {
  if (!input || typeof input !== "object") return { ok: false, error: "De toezichten konden niet gelezen worden." };
  const raw = input as Record<string, unknown>;
  const rawPosts = Array.isArray(raw.posts) ? raw.posts : [];
  const rawAssignments = Array.isArray(raw.assignments) ? raw.assignments : [];
  if (rawPosts.length > MAX_POSTS) return { ok: false, error: `Hoogstens ${MAX_POSTS} plaatsen voor toezicht.` };
  const all = breaksOf(data.grid);
  const isBreak = (b: unknown): b is BreakRef =>
    !!b && typeof b === "object" && all.some((x) => sameBreak(x, b as BreakRef));
  const posts: DutyPost[] = [];
  for (const item of rawPosts) {
    const p = (item ?? {}) as Record<string, unknown>;
    const id = typeof p.id === "string" ? p.id.trim() : "";
    const name = typeof p.name === "string" ? p.name.trim() : "";
    if (!id || id.length > 64 || posts.some((x) => x.id === id)) return { ok: false, error: "Een plaats voor toezicht heeft geen geldige naam." };
    if (!name || name.length > 60) return { ok: false, error: "Geef elke plaats voor toezicht een naam van hoogstens 60 tekens." };
    const needed = typeof p.needed === "number" && Number.isInteger(p.needed) ? p.needed : 0;
    if (needed < 1 || needed > MAX_NEEDED) return { ok: false, error: `Op ${name} zijn 1 tot ${MAX_NEEDED} mensen nodig.` };
    const breaks = (Array.isArray(p.breaks) ? p.breaks : []).filter(isBreak).map((b) => ({ day: b.day, after: b.after }));
    posts.push({ id, name, needed, breaks });
  }
  const teacherIds = new Set(data.teachers.map((t) => t.id));
  let plan: DutyPlan = { posts, assignments: [] };
  for (const item of rawAssignments) {
    const a = (item ?? {}) as Record<string, unknown>;
    const post = posts.find((p) => p.id === a.postId);
    const brk = isBreak(item) ? { day: item.day, after: item.after } : null;
    if (!post || !brk) continue;
    const ids = (Array.isArray(a.teacherIds) ? a.teacherIds : []).filter((t): t is string => typeof t === "string");
    if (ids.some((t) => !teacherIds.has(t))) return { ok: false, error: "Een toezicht verwijst naar een leerkracht die niet meer bestaat." };
    if (!breaksOfPost(data.grid, post).some((b) => sameBreak(b, brk))) continue;
    plan = setAssignment(plan, post.id, brk, ids.slice(0, post.needed));
  }
  const covers = cleanCovers(data, raw.covers);
  if ("error" in covers) return { ok: false, error: covers.error };
  return { ok: true, value: covers.length ? { ...plan, covers } : plan };
}
