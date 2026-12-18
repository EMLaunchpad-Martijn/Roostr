// Lessen verschuiven bij een afwezigheid: valt een lesuur van een klas weg, dan kan het eerste of
// laatste lesuur van die klas naar dat uur schuiven. De klas begint dan later of is vroeger klaar,
// in plaats van een uur studie in het midden van de dag. Alleen voor die ene dag.
import {
  absentAt,
  affectedLessons,
  dayIndexOf,
  lessonsOn,
  relevantSubstitutions,
  schoolOpen,
  withMoves,
  type LessonMove,
  type SubstitutionDay,
} from "./substitutions";
import type { SchoolData } from "./school-schema";
import { roomClosed } from "./school-edit";
import type { Lesson, Placement } from "./types";

export const MAX_MOVES = 40;

const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

export type MoveOption = {
  move: LessonMove;
  lesson: Lesson;
  classId: string;
  // Wat de klas eraan heeft, in gewone taal: "1A is dan na het 6de lesuur klaar".
  gain: string;
  // De lessen van de afwezige leerkracht op het nieuwe uur: die vallen dan weg voor deze klas.
  replaces: { lessonId: string; period: number }[];
};

type DayState = {
  index: number;
  placed: Placement[];
  today: { lesson: Lesson; placement: Placement }[];
  // Lessen die op dit uur geen les zijn voor de klas: afwezige leerkracht en geen vervanger.
  dropped: Set<string>;
};

function state(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay): DayState | null {
  const index = dayIndexOf(data.grid, date);
  if (index === null) return null;
  const placed = withMoves(data, placements, date, day.moves);
  const today = lessonsOn(data, placed, date);
  const affected = affectedLessons(data, placed, date, day.absences);
  const decided = relevantSubstitutions(affected, day.substitutions);
  const dropped = new Set<string>();
  for (const a of affected) {
    if (a.othersPresent.length > 0) continue; // een collega staat er nog: de les gaat door
    const d = decided.find((s) => s.lessonId === a.lesson.id && s.period === a.period);
    if (d?.kind === "vervanger" && d.substituteId) continue;
    dropped.add(`${a.lesson.id}@${a.period}`);
  }
  return { index, placed, today, dropped };
}

/** De lesuren waarop deze klas les heeft die doorgaat, gesorteerd. */
function heldPeriods(s: DayState, classId: string): number[] {
  const out = new Set<number>();
  for (const { lesson, placement } of s.today) {
    if (!lesson.class_ids.includes(classId)) continue;
    if (s.dropped.has(`${lesson.id}@${placement.period}`)) continue;
    out.add(placement.period);
  }
  return [...out].sort((a, b) => a - b);
}

/** Is deze leerkracht op dat uur vrij (geen les, geen vervanging, niet afwezig of onbeschikbaar)? */
function teacherFree(data: SchoolData, s: DayState, day: SubstitutionDay, teacherId: string, period: number, busy: ReadonlySet<string>, ignoreLesson?: string): boolean {
  if (absentAt(data.grid, day.absences, teacherId, period)) return false;
  if (busy.has(`${teacherId}@${period}`)) return false;
  const teacher = data.teachers.find((t) => t.id === teacherId);
  if (teacher?.unavailable.some((u) => u.day === s.index && u.period === period)) return false;
  if (s.today.some(({ lesson, placement }) => placement.period === period && lesson.id !== ignoreLesson && lesson.teacher_ids.includes(teacherId) && !s.dropped.has(`${lesson.id}@${period}`))) return false;
  if (day.substitutions.some((x) => x.period === period && x.substituteId === teacherId && x.kind !== "vervalt")) return false;
  return true;
}

/** Een lokaal voor de les op het nieuwe uur: het eigen lokaal als dat vrij is, anders een passend vrij lokaal. */
function roomFor(data: SchoolData, s: DayState, lesson: Lesson, roomId: string, period: number): string | null {
  const used = new Set(s.today.filter(({ placement, lesson: l }) => placement.period === period && !s.dropped.has(`${l.id}@${period}`)).map(({ placement }) => placement.room_id));
  const closed = (id: string) => roomClosed(data.rooms.find((r) => r.id === id), s.index, period);
  if (!used.has(roomId) && !closed(roomId)) return roomId;
  const size = lesson.size ?? lesson.class_ids.reduce((n, c) => n + (data.classes.find((k) => k.id === c)?.size ?? 0), 0);
  const allowed = lesson.room_ids && lesson.room_ids.length > 0 ? new Set(lesson.room_ids) : null;
  const free = data.rooms.find((r) => !used.has(r.id) && !closed(r.id) && (allowed ? allowed.has(r.id) : r.type === lesson.room_type) && r.capacity >= size);
  return free?.id ?? null;
}

/**
 * Welke lessen kunnen schuiven op deze dag: per klas met een lesuur dat wegvalt (of een springuur)
 * tussen haar lessen, het eerste of laatste lesuur van de klas dat naar dat uur kan. Alleen gewone
 * lessen van één klas, geen deel van een blokuur, met een leerkracht die dan vrij is.
 * `busy` zijn bezette uren van personeel ("id@lesuur", bv. overleg of begeleiding).
 */
export function moveOptions(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay, busy: ReadonlySet<string> = new Set()): MoveOption[] {
  const s = state(data, placements, date, day);
  if (!s) return [];
  const moves = day.moves ?? [];
  if (moves.length >= MAX_MOVES) return [];
  const out: MoveOption[] = [];
  for (const klass of data.classes) {
    const held = heldPeriods(s, klass.id);
    if (held.length < 2) continue;
    const first = held[0];
    const last = held[held.length - 1];
    // Uren tussen het eerste en het laatste lesuur zonder les die doorgaat.
    const gaps: number[] = [];
    for (let p = first + 1; p < last; p++) if (!held.includes(p) && schoolOpen(data, date, p)) gaps.push(p);
    if (gaps.length === 0) continue;
    const edges: { period: number; which: "eerste" | "laatste" }[] = [
      { period: last, which: "laatste" },
      { period: first, which: "eerste" },
    ];
    for (const edge of edges) {
      const here = s.today.filter(({ lesson, placement }) => placement.period === edge.period && lesson.class_ids.includes(klass.id) && !s.dropped.has(`${lesson.id}@${edge.period}`));
      // Precies één gewone les van alleen deze klas.
      if (here.length !== 1) continue;
      const { lesson, placement } = here[0];
      if (lesson.class_ids.length !== 1 || lesson.cluster || lesson.teacher_ids.length === 0) continue;
      // Geen deel van een blokuur.
      if (s.placed.some((p) => p.day === s.index && p.lesson_id === lesson.id && Math.abs(p.period - edge.period) === 1)) continue;
      // Al verschoven vandaag: niet nog eens.
      if (moves.some((m) => m.lessonId === lesson.id && m.to === edge.period)) continue;
      for (const to of edge.which === "laatste" ? gaps : [...gaps].reverse()) {
        if (s.placed.some((p) => p.day === s.index && p.lesson_id === lesson.id && p.period === to)) continue;
        if (lesson.not_periods?.includes(to)) continue;
        if (moves.some((m) => m.lessonId === lesson.id && m.from === to)) continue;
        if (!lesson.teacher_ids.every((t) => teacherFree(data, s, day, t, to, busy, lesson.id))) continue;
        const roomId = roomFor(data, s, lesson, placement.room_id, to);
        if (!roomId) continue;
        const remaining = held.filter((p) => p !== edge.period).concat(to).sort((a, b) => a - b);
        const gain =
          edge.which === "laatste"
            ? `${klass.name} is dan na het ${ord(remaining[remaining.length - 1] + 1)} lesuur klaar (in plaats van na het ${ord(last + 1)})`
            : `${klass.name} begint dan pas het ${ord(remaining[0] + 1)} lesuur (in plaats van het ${ord(first + 1)})`;
        const replaces = s.today
          .filter(({ lesson: l, placement: p }) => p.period === to && l.class_ids.includes(klass.id) && s.dropped.has(`${l.id}@${to}`))
          .map(({ lesson: l }) => ({ lessonId: l.id, period: to }));
        out.push({
          move: { lessonId: lesson.id, from: placement.period, to, ...(roomId !== placement.room_id ? { roomId } : {}) },
          lesson,
          classId: klass.id,
          gain,
          replaces,
        });
        break; // per rand één voorstel: het eerste passende uur
      }
    }
  }
  return out;
}

/**
 * Houdt alleen verschuivingen die nog kunnen: de les staat op dat uur in het rooster, het nieuwe uur
 * is vrij voor de klas en de leerkracht, en een les verschuift niet naar een uur waar een andere
 * verschuiving van dezelfde les begint. Wat niet meer kan, valt weg.
 */
export function cleanMoves(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay, input: unknown, busy: ReadonlySet<string> = new Set()): LessonMove[] {
  const raw = Array.isArray(input) ? input.slice(0, MAX_MOVES) : [];
  const index = dayIndexOf(data.grid, date);
  if (index === null) return [];
  const kept: LessonMove[] = [];
  for (const item of raw) {
    const r = (item ?? {}) as Record<string, unknown>;
    const lessonId = typeof r.lessonId === "string" ? r.lessonId : "";
    const from = typeof r.from === "number" && Number.isInteger(r.from) ? r.from : -1;
    const to = typeof r.to === "number" && Number.isInteger(r.to) ? r.to : -1;
    const roomId = typeof r.roomId === "string" && data.rooms.some((x) => x.id === r.roomId) ? r.roomId : null;
    const lesson = data.lessons.find((l) => l.id === lessonId);
    if (!lesson || to < 0 || to >= data.grid.periods.length) continue;
    const original = placements.find((p) => p.day === index && p.lesson_id === lessonId && p.period === from);
    if (!original) continue;
    if (typeof r.swap === "string") {
      // Een ruil: alleen samen met de omgekeerde verschuiving van de andere les, en alleen als ze nog kan.
      if (kept.some((m) => m.lessonId === lessonId || m.lessonId === r.swap)) continue;
      const other = raw.find((x) => {
        const o = (x ?? {}) as Record<string, unknown>;
        return o.lessonId === r.swap && o.swap === lessonId && o.from === to && o.to === from;
      });
      if (!other) continue;
      const s = state(data, placements, date, { ...day, moves: kept });
      const partner = data.lessons.find((l) => l.id === r.swap);
      if (!s || !partner) continue;
      const pair = swapPair(data, s, day, busy, kept, lesson, from, partner, to);
      if (pair) kept.push(...pair);
      continue;
    }
    if (kept.some((m) => m.lessonId === lessonId && (m.from === from || m.from === to || m.to === from || m.to === to))) continue;
    if (from === to) {
      // Alleen een ander lokaal (het eigen lokaal is die dag niet beschikbaar).
      if (!roomId || roomId === original.room_id) continue;
      const s = state(data, placements, date, { ...day, moves: kept });
      if (!s) continue;
      const taken = s.today.some(({ lesson: l, placement: p }) => p.period === from && l.id !== lessonId && p.room_id === roomId && !s.dropped.has(`${l.id}@${from}`));
      if (taken) continue;
      kept.push({ lessonId, from, to, roomId });
      continue;
    }
    if (placements.some((p) => p.day === index && p.lesson_id === lessonId && p.period === to)) continue;
    if (!schoolOpen(data, date, to)) continue;
    if (lesson.not_periods?.includes(to)) continue;
    const move: LessonMove = { lessonId, from, to, ...(roomId ? { roomId } : {}) };
    // Het nieuwe uur moet vrij zijn, met de verschuivingen die al bleven (zonder deze).
    const s = state(data, placements, date, { ...day, moves: kept });
    if (!s) continue;
    const classBusy = s.today.some(
      ({ lesson: l, placement: p }) => p.period === to && l.id !== lessonId && l.class_ids.some((c) => lesson.class_ids.includes(c)) && !s.dropped.has(`${l.id}@${to}`),
    );
    if (classBusy) continue;
    if (!lesson.teacher_ids.every((t) => teacherFree(data, s, day, t, to, busy, lessonId))) continue;
    kept.push(move);
  }
  return kept;
}

export type SwapOption = {
  // De eigen les en het uur waar ze nu staat.
  mine: { lessonId: string; period: number };
  // De les van een collega in dezelfde klas, op een ander uur van die dag.
  theirs: { lessonId: string; period: number; teacherIds: string[] };
  classId: string;
  moves: [LessonMove, LessonMove];
};

/** Kan deze les meedoen aan een ruil: een gewone les van één klas, met leerkracht, geen deel van een blok, vandaag nog niet verschoven. */
function swappable(s: DayState, moves: LessonMove[], lesson: Lesson, period: number): boolean {
  if (lesson.class_ids.length !== 1 || lesson.cluster || lesson.teacher_ids.length === 0) return false;
  if (s.dropped.has(`${lesson.id}@${period}`)) return false;
  if (moves.some((m) => m.lessonId === lesson.id)) return false;
  return !s.placed.some((p) => p.day === s.index && p.lesson_id === lesson.id && Math.abs(p.period - period) === 1);
}

/** Een lokaal voor de les op het uur van de andere les: het eigen lokaal, anders dat van de andere les (die vertrekt), anders een passend vrij lokaal. */
function swapRoom(data: SchoolData, s: DayState, lesson: Lesson, ownRoom: string, period: number, leaving: string, leftRoom: string): string | null {
  const used = new Set(
    s.today.filter(({ placement, lesson: l }) => placement.period === period && l.id !== leaving && !s.dropped.has(`${l.id}@${period}`)).map(({ placement }) => placement.room_id),
  );
  const closed = (id: string) => roomClosed(data.rooms.find((r) => r.id === id), s.index, period);
  if (!used.has(ownRoom) && !closed(ownRoom)) return ownRoom;
  const size = lesson.size ?? lesson.class_ids.reduce((n, c) => n + (data.classes.find((k) => k.id === c)?.size ?? 0), 0);
  const allowed = lesson.room_ids && lesson.room_ids.length > 0 ? new Set(lesson.room_ids) : null;
  const fits = (r: SchoolData["rooms"][number]) => !used.has(r.id) && !closed(r.id) && (allowed ? allowed.has(r.id) : r.type === lesson.room_type) && r.capacity >= size;
  const left = data.rooms.find((r) => r.id === leftRoom);
  if (left && fits(left)) return left.id;
  return data.rooms.find(fits)?.id ?? null;
}

/**
 * De twee verschuivingen van een ruil, of null als die niet kan: twee lessen van dezelfde klas op dezelfde dag
 * wisselen van uur. Elke leerkracht moet op het nieuwe uur vrij zijn, en elke les krijgt een lokaal.
 */
function swapPair(data: SchoolData, s: DayState, day: SubstitutionDay, busy: ReadonlySet<string>, moves: LessonMove[], a: Lesson, p: number, b: Lesson, q: number): [LessonMove, LessonMove] | null {
  if (a.id === b.id || p === q) return null;
  const at = (lesson: Lesson, period: number) => s.today.find(({ lesson: l, placement }) => l.id === lesson.id && placement.period === period)?.placement;
  const pa = at(a, p);
  const pb = at(b, q);
  if (!pa || !pb) return null;
  if (!swappable(s, moves, a, p) || !swappable(s, moves, b, q)) return null;
  if (a.class_ids[0] !== b.class_ids[0]) return null;
  if (a.teacher_ids.some((t) => b.teacher_ids.includes(t))) return null;
  if (a.not_periods?.includes(q) || b.not_periods?.includes(p)) return null;
  if (s.placed.some((x) => x.day === s.index && ((x.lesson_id === a.id && x.period === q) || (x.lesson_id === b.id && x.period === p)))) return null;
  if (!a.teacher_ids.every((t) => teacherFree(data, s, day, t, q, busy, a.id))) return null;
  if (!b.teacher_ids.every((t) => teacherFree(data, s, day, t, p, busy, b.id))) return null;
  const roomA = swapRoom(data, s, a, pa.room_id, q, b.id, pb.room_id);
  const roomB = swapRoom(data, s, b, pb.room_id, p, a.id, pa.room_id);
  if (!roomA || !roomB) return null;
  return [
    { lessonId: a.id, from: p, to: q, ...(roomA !== pa.room_id ? { roomId: roomA } : {}), swap: b.id },
    { lessonId: b.id, from: q, to: p, ...(roomB !== pb.room_id ? { roomId: roomB } : {}), swap: a.id },
  ];
}

/**
 * Met wie kan deze leerkracht op deze dag een lesuur ruilen? Per eigen les de lessen van collega's in
 * dezelfde klas op een ander uur, waarbij beide leerkrachten op het nieuwe uur vrij zijn.
 */
export function swapOptions(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay, teacherId: string, busy: ReadonlySet<string> = new Set()): SwapOption[] {
  const s = state(data, placements, date, day);
  if (!s) return [];
  const moves = day.moves ?? [];
  if (moves.length + 2 > MAX_MOVES) return [];
  if (day.absences.some((x) => x.teacherId === teacherId && x.part === null)) return [];
  const out: SwapOption[] = [];
  for (const { lesson: a, placement: pa } of s.today) {
    if (!a.teacher_ids.includes(teacherId)) continue;
    for (const { lesson: b, placement: pb } of s.today) {
      if (b.teacher_ids.includes(teacherId)) continue;
      const pair = swapPair(data, s, day, busy, moves, a, pa.period, b, pb.period);
      if (!pair) continue;
      out.push({
        mine: { lessonId: a.id, period: pa.period },
        theirs: { lessonId: b.id, period: pb.period, teacherIds: b.teacher_ids },
        classId: a.class_ids[0],
        moves: pair,
      });
    }
  }
  return out.sort((x, y) => x.mine.period - y.mine.period || x.theirs.period - y.theirs.period);
}

/** Alleen een ander lokaal, op hetzelfde lesuur? */
export const roomOnly = (move: LessonMove) => move.from === move.to;

/**
 * Een verschuiving in gewone taal: "Wiskunde 1A van het 8ste naar het 3de lesuur (10.25)", of bij
 * alleen een ander lokaal "Wiskunde 1A, 3de lesuur (10.25): in A102".
 */
export function moveText(data: SchoolData, move: LessonMove): string {
  const lesson = data.lessons.find((l) => l.id === move.lessonId);
  const classes = (lesson?.class_ids ?? []).map((c) => data.classes.find((k) => k.id === c)?.name ?? "?").join(", ");
  const room = move.roomId ? data.rooms.find((r) => r.id === move.roomId)?.name : null;
  const at = data.grid.periods[move.to];
  if (roomOnly(move)) return `${lesson?.subject ?? "Les"} ${classes}, ${ord(move.from + 1)} lesuur${at ? ` (${at})` : ""}: in ${room ?? "een ander lokaal"}`;
  const swapped = move.swap ? data.lessons.find((l) => l.id === move.swap)?.subject : null;
  return `${lesson?.subject ?? "Les"} ${classes} van het ${ord(move.from + 1)} naar het ${ord(move.to + 1)} lesuur${at ? ` (${at})` : ""}${room ? `, in ${room}` : ""}${swapped ? ` (geruild met ${swapped})` : ""}`;
}

/** Per leerkracht de verschuivingen van zijn of haar lessen, als sleutel en tekst (voor mail en meldingen). */
export function moveItems(data: SchoolData, day: SubstitutionDay): Map<string, { key: string; text: string }[]> {
  const out = new Map<string, { key: string; text: string }[]>();
  for (const m of day.moves ?? []) {
    const lesson = data.lessons.find((l) => l.id === m.lessonId);
    if (!lesson) continue;
    for (const t of lesson.teacher_ids) out.set(t, [...(out.get(t) ?? []), { key: `verschoven:${m.lessonId}@${m.from}>${m.to}:${m.roomId ?? ""}`, text: moveText(data, m) }]);
  }
  return out;
}

export type RoomChange = {
  lessonId: string;
  period: number;
  subject: string;
  classIds: string[];
  // De vrije lokalen op dat uur, het best passende eerst (zelfde soort, groot genoeg).
  rooms: string[];
  // Al een ander lokaal gekozen voor deze les op dit uur.
  chosen: string | null;
};

/**
 * Een lokaal is op deze dag niet beschikbaar: elke les die er staat, met de lokalen die dan vrij zijn.
 * Eerst lokalen van dezelfde soort die groot genoeg zijn, daarna de andere die groot genoeg zijn.
 */
export function roomChanges(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay, roomId: string): RoomChange[] {
  const moves = day.moves ?? [];
  const others = moves.filter((m) => !(roomOnly(m) && placements.some((p) => p.lesson_id === m.lessonId && p.period === m.from && p.room_id === roomId)));
  const s = state(data, placements, date, { ...day, moves: others });
  if (!s) return [];
  const out: RoomChange[] = [];
  for (const { lesson, placement } of s.today) {
    if (placement.room_id !== roomId || s.dropped.has(`${lesson.id}@${placement.period}`)) continue;
    const p = placement.period;
    const used = new Set(
      s.today.filter(({ lesson: l, placement: q }) => q.period === p && l.id !== lesson.id && !s.dropped.has(`${l.id}@${p}`)).map(({ placement: q }) => q.room_id),
    );
    for (const m of others) if (m.to === p && m.roomId) used.add(m.roomId);
    const size = lesson.size ?? lesson.class_ids.reduce((n, c) => n + (data.classes.find((k) => k.id === c)?.size ?? 0), 0);
    const free = data.rooms.filter((r) => r.id !== roomId && !used.has(r.id) && !roomClosed(r, s.index, p) && r.capacity >= size);
    free.sort((a, b) => Number(b.type === lesson.room_type) - Number(a.type === lesson.room_type) || a.capacity - b.capacity || a.name.localeCompare(b.name, "nl", { numeric: true }));
    const chosen = moves.find((m) => roomOnly(m) && m.lessonId === lesson.id && m.from === p)?.roomId ?? null;
    out.push({ lessonId: lesson.id, period: p, subject: lesson.subject, classIds: lesson.class_ids, rooms: free.map((r) => r.id), chosen });
  }
  return out.sort((a, b) => a.period - b.period);
}
