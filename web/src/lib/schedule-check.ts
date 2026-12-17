// Een rooster narekenen in de browser: harde regels (conflicten), de kwaliteitsscore
// en het verplaatsen van een les. De regels en de score volgen de solver
// (solver/roostr_solver/solve.py); de test schedule-check.test.ts bewaakt dat.
import type { SchoolData } from "./school-schema";
import type { Lesson, Placement, Room, Score, Slot, TimeGrid } from "./types";

export type Conflict = { code: string; message: string };

// Dezelfde gewichten als de standaard van de solver (models.py, Weights).
const weights = { class_gap: 10, class_late_start: 8, teacher_gap: 3, spread: 2, wish: 1, home_room: 1 };

const slotKey = (day: number, period: number) => `${day}-${period}`;

/** 1 -> "1ste", 2 -> "2de", 8 -> "8ste". */
export function ordinal(n: number): string {
  return `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;
}

export function slotName(grid: TimeGrid, day: number, period: number): string {
  return `${(grid.days[day] ?? `dag ${day + 1}`).toLowerCase()} het ${ordinal(period + 1)} uur`;
}

export function lessonLabel(school: SchoolData, lesson: Lesson): string {
  const names = lesson.class_ids.map((id) => school.classes.find((c) => c.id === id)?.name ?? id);
  return `${lesson.subject} (${names.join(", ")})`;
}

function lessonSize(school: SchoolData, lesson: Lesson): number {
  if (lesson.size != null) return lesson.size;
  return lesson.class_ids.reduce((sum, id) => sum + (school.classes.find((c) => c.id === id)?.size ?? 0), 0);
}

export function roomSuits(school: SchoolData, lesson: Lesson, room: Room): boolean {
  return (
    room.type === lesson.room_type &&
    room.capacity >= lessonSize(school, lesson) &&
    (!lesson.room_ids?.length || lesson.room_ids.includes(room.id))
  );
}

/**
 * Het lokaal waar deze les liefst staat, en van wie het is: het eigen lokaal van de
 * (eerste) leerkracht die er een heeft, anders het vaste lokaal van de klas. Alleen
 * als dat lokaal bij de les past. Zelfde regel als `preferred_room` in de solver.
 */
export function preferredRoom(school: SchoolData, lesson: Lesson): { roomId: string; owner: "teacher" | "class"; ownerId: string } | null {
  const suits = (roomId: string | null | undefined): roomId is string => {
    const room = roomId ? school.rooms.find((r) => r.id === roomId) : undefined;
    return !!room && roomSuits(school, lesson, room);
  };
  for (const id of lesson.teacher_ids) {
    const home = school.teachers.find((t) => t.id === id)?.home_room_id;
    if (suits(home)) return { roomId: home, owner: "teacher", ownerId: id };
  }
  for (const id of lesson.class_ids) {
    const home = school.classes.find((c) => c.id === id)?.home_room_id;
    if (suits(home)) return { roomId: home, owner: "class", ownerId: id };
  }
  return null;
}

/** Dagen waarop de les als blokuur staat: twee lesuren na elkaar, zelfde lokaal, niet over de middag. */
function blockDays(grid: TimeGrid, placed: Placement[]): number {
  const byDay = new Map<number, Map<number, string>>();
  for (const p of placed) {
    if (!byDay.has(p.day)) byDay.set(p.day, new Map());
    byDay.get(p.day)!.set(p.period, p.room_id);
  }
  let days = 0;
  for (const periods of byDay.values()) {
    for (const [period, room] of periods) {
      if (period !== grid.lunch_after && periods.get(period + 1) === room) {
        days++;
        break;
      }
    }
  }
  return days;
}

/** Springuren en late starts op één dag, gegeven per lesuur of er les is. */
function gapsOfDay(busy: boolean[]): { gaps: number; late: number } {
  const first = busy.indexOf(true);
  if (first === -1) return { gaps: 0, late: 0 };
  const last = busy.lastIndexOf(true);
  let gaps = 0;
  for (let p = first + 1; p < last; p++) if (!busy[p]) gaps++;
  return { gaps, late: first };
}

type Index = {
  lessons: Map<string, Lesson>;
  byLesson: Map<string, Placement[]>;
  closed: Set<string>;
  known: Placement[];
};

function indexOf(school: SchoolData, placements: Placement[]): Index {
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const byLesson = new Map<string, Placement[]>();
  const known: Placement[] = [];
  for (const p of placements) {
    if (!lessons.has(p.lesson_id)) continue;
    known.push(p);
    byLesson.set(p.lesson_id, [...(byLesson.get(p.lesson_id) ?? []), p]);
  }
  return { lessons, byLesson, closed: new Set(school.grid.closed.map((s) => slotKey(s.day, s.period))), known };
}

/** Per leerkracht of klas: op welke lesuren is er les? */
function busyGrid(school: SchoolData, index: Index, kind: "teacher" | "class", id: string): boolean[][] {
  const grid = school.grid.days.map(() => school.grid.periods.map(() => false));
  for (const p of index.known) {
    const lesson = index.lessons.get(p.lesson_id)!;
    if (!(kind === "teacher" ? lesson.teacher_ids : lesson.class_ids).includes(id)) continue;
    if (index.closed.has(slotKey(p.day, p.period))) continue;
    if (grid[p.day]?.[p.period] !== undefined) grid[p.day][p.period] = true;
  }
  return grid;
}

/** Strafpunten voor spreiding van één les: meer dan één keer per dag, een blokuur telt als één keer. */
function spreadOf(school: SchoolData, lesson: Lesson, placed: Placement[]): number {
  const blocks = lesson.double_periods ?? 0;
  if (lesson.hours - blocks > school.grid.days.length) return 0;
  const perDay = new Map<number, number>();
  for (const p of placed) perDay.set(p.day, (perDay.get(p.day) ?? 0) + 1);
  let excess = 0;
  for (const n of perDay.values()) excess += Math.max(0, n - 1);
  return Math.max(0, excess - Math.min(blocks, blockDays(school.grid, placed)));
}

// ── Kwaliteit ───────────────────────────────────────────────────────────────

export type TeacherReport = {
  id: string;
  name: string;
  hours: number;
  days: number;
  gaps: number;
  longestDay: number;
  wishes: number;
  wishesBroken: number;
  wishPenalty: number;
  // Lesuren die niet in het eigen lokaal van deze leerkracht staan.
  roomMisses: number;
};
export type ClassReport = {
  id: string;
  name: string;
  hours: number;
  gaps: number;
  lateStarts: number;
  longestDay: number;
  repeats: number;
  // Lesuren die niet in het vaste lokaal van deze klas staan.
  roomMisses: number;
};
export type RoomReport = { id: string; name: string; type: string; used: number; open: number };
export type QualityReport = {
  teachers: TeacherReport[];
  classes: ClassReport[];
  rooms: RoomReport[];
  score: Score;
  // Heeft minstens één leerkracht of klas een eigen lokaal? Zo niet, dan is die kolom overbodig.
  homeRooms: boolean;
};

export function qualityReport(school: SchoolData, placements: Placement[]): QualityReport {
  const index = indexOf(school, placements);
  const spread = new Map(school.lessons.map((l) => [l.id, spreadOf(school, l, index.byLesson.get(l.id) ?? [])]));

  // Lesuren buiten het eigen lokaal, geteld bij de leerkracht of klas van wie het lokaal is.
  const roomMisses = new Map<string, number>();
  for (const lesson of school.lessons) {
    const home = preferredRoom(school, lesson);
    if (!home) continue;
    const missed = (index.byLesson.get(lesson.id) ?? []).filter((p) => p.room_id !== home.roomId).length;
    const k = `${home.owner}:${home.ownerId}`;
    roomMisses.set(k, (roomMisses.get(k) ?? 0) + missed);
  }

  const teachers = school.teachers.map((t): TeacherReport => {
    const grid = busyGrid(school, index, "teacher", t.id);
    const perDay = grid.map((day) => day.filter(Boolean).length);
    const broken = t.wishes.filter((w) => grid[w.slot.day]?.[w.slot.period]);
    return {
      id: t.id,
      name: t.name,
      hours: perDay.reduce((a, b) => a + b, 0),
      days: perDay.filter((n) => n > 0).length,
      gaps: grid.reduce((sum, day) => sum + gapsOfDay(day).gaps, 0),
      longestDay: Math.max(0, ...perDay),
      wishes: t.wishes.length,
      wishesBroken: broken.length,
      wishPenalty: broken.reduce((sum, w) => sum + w.weight, 0),
      roomMisses: roomMisses.get(`teacher:${t.id}`) ?? 0,
    };
  });

  const classes = school.classes.map((c): ClassReport => {
    const grid = busyGrid(school, index, "class", c.id);
    const perDay = grid.map((day) => day.filter(Boolean).length);
    const days = grid.map(gapsOfDay);
    return {
      id: c.id,
      name: c.name,
      hours: perDay.reduce((a, b) => a + b, 0),
      gaps: days.reduce((sum, d) => sum + d.gaps, 0),
      lateStarts: days.reduce((sum, d) => sum + d.late, 0),
      longestDay: Math.max(0, ...perDay),
      repeats: school.lessons.filter((l) => l.class_ids.includes(c.id)).reduce((sum, l) => sum + (spread.get(l.id) ?? 0), 0),
      roomMisses: roomMisses.get(`class:${c.id}`) ?? 0,
    };
  });

  const open = school.grid.days.length * school.grid.periods.length - index.closed.size;
  const rooms = school.rooms.map((r): RoomReport => ({
    id: r.id,
    name: r.name,
    type: r.type,
    used: new Set(index.known.filter((p) => p.room_id === r.id).map((p) => slotKey(p.day, p.period))).size,
    open,
  }));

  const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0);
  const score: Score = {
    class_gaps: sum(classes, (c) => c.gaps),
    class_late_starts: sum(classes, (c) => c.lateStarts),
    teacher_gaps: sum(teachers, (t) => t.gaps),
    spread: [...spread.values()].reduce((a, b) => a + b, 0),
    wishes_broken: sum(teachers, (t) => t.wishesBroken),
    room_misses: [...roomMisses.values()].reduce((a, b) => a + b, 0),
    penalty: 0,
  };
  score.penalty =
    weights.class_gap * score.class_gaps +
    weights.class_late_start * score.class_late_starts +
    weights.teacher_gap * score.teacher_gaps +
    weights.spread * score.spread +
    weights.wish * sum(teachers, (t) => t.wishPenalty) +
    weights.home_room * score.room_misses;
  return { teachers, classes, rooms, score, homeRooms: roomMisses.size > 0 };
}

export function scoreOf(school: SchoolData, placements: Placement[]): Score {
  return qualityReport(school, placements).score;
}

// ── Harde regels ────────────────────────────────────────────────────────────

/** Alle overtredingen van harde regels in dit rooster, in gewone taal. Leeg = het rooster klopt. */
export function findConflicts(school: SchoolData, placements: Placement[]): Conflict[] {
  const { grid } = school;
  const index = indexOf(school, placements);
  const teachers = new Map(school.teachers.map((t) => [t.id, t]));
  const classes = new Map(school.classes.map((c) => [c.id, c]));
  const rooms = new Map(school.rooms.map((r) => [r.id, r]));
  const out = new Map<string, Conflict>();
  const add = (code: string, message: string) => out.set(message, { code, message });
  const label = (l: Lesson) => lessonLabel(school, l);
  const both = (ids: string[]) => [...new Set(ids)].map((id) => label(index.lessons.get(id)!)).join(" en ");

  if (index.known.length < placements.length) {
    add("les_bestaat_niet", "Dit rooster bevat lessen die niet meer in de gegevens staan.");
  }

  const teacherAt = new Map<string, string[]>();
  const classAt = new Map<string, { groups: Set<string>; lessons: string[] }>();
  const roomAt = new Map<string, string[]>();
  const push = (map: Map<string, string[]>, k: string, v: string) => map.set(k, [...(map.get(k) ?? []), v]);

  for (const p of index.known) {
    const lesson = index.lessons.get(p.lesson_id)!;
    const where = slotName(grid, p.day, p.period);
    const k = slotKey(p.day, p.period);
    if (p.day >= grid.days.length || p.period >= grid.periods.length || index.closed.has(k)) {
      add("gesloten", `${label(lesson)} staat op ${where}, maar dan is er geen les.`);
    }
    const room = rooms.get(p.room_id);
    if (!room) add("lokaal_bestaat_niet", `${label(lesson)} staat in een lokaal dat niet meer bestaat.`);
    else if (room.type !== lesson.room_type) {
      add("lokaal_soort", `${label(lesson)} heeft een lokaal van de soort ${lesson.room_type} nodig; ${room.name} is dat niet.`);
    } else if (!roomSuits(school, lesson, room)) {
      add("lokaal_past_niet", `${room.name} past niet voor ${label(lesson)} (te klein of niet toegelaten).`);
    }
    push(roomAt, `${p.room_id}@${k}`, lesson.id);
    for (const tid of lesson.teacher_ids) {
      const t = teachers.get(tid);
      if (!t) continue;
      if (t.unavailable.some((s) => s.day === p.day && s.period === p.period)) {
        add("niet_beschikbaar", `${label(lesson)} kan niet op ${where}: ${t.name} is dan niet beschikbaar.`);
      }
      push(teacherAt, `${tid}@${k}`, lesson.id);
    }
    for (const cid of lesson.class_ids) {
      const entry = classAt.get(`${cid}@${k}`) ?? { groups: new Set<string>(), lessons: [] };
      entry.groups.add(lesson.cluster || lesson.id);
      entry.lessons.push(lesson.id);
      classAt.set(`${cid}@${k}`, entry);
    }
  }

  const whereOf = (k: string) => {
    const [day, period] = k.split("@")[1].split("-").map(Number);
    return slotName(grid, day, period);
  };
  for (const [k, ids] of teacherAt) {
    if (ids.length > 1) add("leerkracht_dubbel", `${teachers.get(k.split("@")[0])!.name} heeft op ${whereOf(k)} al les: ${both(ids)}.`);
  }
  for (const [k, entry] of classAt) {
    if (entry.groups.size > 1) {
      add("klas_dubbel", `Klas ${classes.get(k.split("@")[0])?.name ?? "?"} heeft op ${whereOf(k)} al les: ${both(entry.lessons)}.`);
    }
  }
  for (const [k, ids] of roomAt) {
    if (ids.length > 1) add("lokaal_dubbel", `${rooms.get(k.split("@")[0])?.name ?? "Het lokaal"} is op ${whereOf(k)} al bezet: ${both(ids)}.`);
  }

  for (const lesson of school.lessons) {
    const placed = index.byLesson.get(lesson.id) ?? [];
    if (placed.length !== lesson.hours) {
      add("uren", `${label(lesson)}: ${placed.length} van de ${lesson.hours} lesuren staan in het rooster.`);
    }
    if (lesson.max_per_day != null) {
      const perDay = new Map<number, number>();
      for (const p of placed) perDay.set(p.day, (perDay.get(p.day) ?? 0) + 1);
      for (const [day, n] of perDay) {
        if (n > lesson.max_per_day) {
          add("max_per_dag", `${label(lesson)} staat ${n} keer op ${grid.days[day]?.toLowerCase()}, maar mag maximaal ${lesson.max_per_day} keer per dag.`);
        }
      }
    }
    const blocks = lesson.double_periods ?? 0;
    if (blocks > 0 && placed.length === lesson.hours && blockDays(grid, placed) < blocks) {
      add(
        "blokuur",
        `${label(lesson)} heeft ${blocks === 1 ? "een blokuur" : `${blocks} blokuren`} nodig: twee lesuren na elkaar in hetzelfde lokaal, niet over de middag.`,
      );
    }
  }

  const clusters = new Map<string, Lesson[]>();
  for (const lesson of school.lessons) {
    if (lesson.cluster) clusters.set(lesson.cluster, [...(clusters.get(lesson.cluster) ?? []), lesson]);
  }
  for (const [name, members] of clusters) {
    const slots = members.map((m) =>
      (index.byLesson.get(m.id) ?? [])
        .map((p) => slotKey(p.day, p.period))
        .sort()
        .join(","),
    );
    if (new Set(slots).size > 1) add("cluster", `De lessen van cluster ${name} moeten altijd tegelijk staan.`);
  }

  for (const t of school.teachers) {
    if (t.max_days_per_week == null) continue;
    const days = busyGrid(school, index, "teacher", t.id).filter((day) => day.some(Boolean)).length;
    if (days > t.max_days_per_week) {
      const n = t.max_days_per_week;
      add("leerkracht_max_dagen", `${t.name} heeft op ${days} dagen les, maar komt maximaal ${n} ${n === 1 ? "dag" : "dagen"} per week.`);
    }
  }
  for (const t of school.teachers) {
    if (t.max_periods_per_day == null) continue;
    busyGrid(school, index, "teacher", t.id).forEach((day, d) => {
      const n = day.filter(Boolean).length;
      if (n > t.max_periods_per_day!) {
        add("leerkracht_max_per_dag", `${t.name} heeft op ${grid.days[d].toLowerCase()} ${n} lesuren, maar maximaal ${t.max_periods_per_day} per dag.`);
      }
    });
  }
  for (const c of school.classes) {
    if (c.max_periods_per_day == null) continue;
    busyGrid(school, index, "class", c.id).forEach((day, d) => {
      const n = day.filter(Boolean).length;
      if (n > c.max_periods_per_day!) {
        add("klas_max_per_dag", `Klas ${c.name} heeft op ${grid.days[d].toLowerCase()} ${n} lesuren, maar maximaal ${c.max_periods_per_day} per dag.`);
      }
    });
  }
  // De meest rechtstreekse oorzaak eerst; dat is de volgorde waarin we ze uitleggen.
  return [...out.values()].sort((a, b) => rank(a.code) - rank(b.code));
}

const order = ["gesloten", "niet_beschikbaar", "leerkracht_dubbel", "klas_dubbel", "lokaal_dubbel", "lokaal_soort", "lokaal_past_niet"];
const rank = (code: string) => (order.includes(code) ? order.indexOf(code) : order.length);

// ── Een les verplaatsen ─────────────────────────────────────────────────────

const samePlace = (a: Placement, b: { lesson_id: string; day: number; period: number }) =>
  a.lesson_id === b.lesson_id && a.day === b.day && a.period === b.period;

export type Move = {
  placements: Placement[];
  // Waar de versleepte les (en de lessen uit dezelfde cluster) nu staat.
  moved: Placement[];
  // Lessen die van plaats wisselden: van de doelplek naar de oude plek.
  swapped: { from: Placement; to: Placement }[];
};

/**
 * Verplaatst één lesuur naar een ander slot. Lessen uit dezelfde cluster gaan mee.
 * Staat er op de doelplek al een les van dezelfde klas of leerkracht, dan wisselen
 * die van plaats. Een les gaat naar haar eigen lokaal als dat vrij is, houdt anders
 * haar lokaal, en krijgt een ander passend vrij lokaal als ook dat bezet is.
 */
export function moveLesson(school: SchoolData, placements: Placement[], source: Placement, to: Slot): Move {
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const groupOf = (p: Placement): Placement[] => {
    const cluster = lessons.get(p.lesson_id)?.cluster;
    if (!cluster) return placements.filter((q) => samePlace(q, p));
    return placements.filter((q) => q.day === p.day && q.period === p.period && lessons.get(q.lesson_id)?.cluster === cluster);
  };

  const going = groupOf(source);
  const goingSet = new Set(going);
  const involved = (list: Placement[]) => ({
    teachers: new Set(list.flatMap((p) => lessons.get(p.lesson_id)?.teacher_ids ?? [])),
    classes: new Set(list.flatMap((p) => lessons.get(p.lesson_id)?.class_ids ?? [])),
  });
  const mine = involved(going);
  const coming: Placement[] = [];
  for (const p of placements) {
    if (p.day !== to.day || p.period !== to.period || goingSet.has(p) || coming.includes(p)) continue;
    const lesson = lessons.get(p.lesson_id);
    if (!lesson) continue;
    const clash = lesson.teacher_ids.some((t) => mine.teachers.has(t)) || lesson.class_ids.some((c) => mine.classes.has(c));
    if (clash) for (const q of groupOf(p)) if (!coming.includes(q)) coming.push(q);
  }

  const rest = placements.filter((p) => !goingSet.has(p) && !coming.includes(p));
  const taken = new Set(rest.map((p) => `${p.room_id}@${slotKey(p.day, p.period)}`));
  const place = (p: Placement, slot: Slot): Placement => {
    const lesson = lessons.get(p.lesson_id);
    const k = slotKey(slot.day, slot.period);
    let room = p.room_id;
    // Het eigen lokaal gaat voor als het vrij is. Een blokuur houdt liever haar lokaal: beide uren horen samen.
    const home = lesson && !lesson.double_periods ? preferredRoom(school, lesson)?.roomId : undefined;
    if (home && !taken.has(`${home}@${k}`)) room = home;
    else if (taken.has(`${room}@${k}`) && lesson) {
      room = school.rooms.find((r) => roomSuits(school, lesson, r) && !taken.has(`${r.id}@${k}`))?.id ?? room;
    }
    taken.add(`${room}@${k}`);
    return { lesson_id: p.lesson_id, day: slot.day, period: slot.period, room_id: room };
  };

  const moved = going.map((p) => place(p, to));
  const back = { day: source.day, period: source.period };
  const swapped = coming.map((p) => ({ from: p, to: place(p, back) }));
  const next = [...rest, ...moved, ...swapped.map((s) => s.to)].sort(
    (a, b) => a.day - b.day || a.period - b.period || a.lesson_id.localeCompare(b.lesson_id),
  );
  return { placements: next, moved, swapped };
}

export type MoveCheck = {
  // goed: kan zonder strafpunten erbij. minder: kan, maar het rooster wordt er minder goed van.
  kind: "goed" | "minder" | "kan_niet";
  reasons: string[];
  move: Move | null;
  // Verschil in strafpunten (positief = slechter).
  delta: number;
};

const metricNames: [keyof Score, string, string][] = [
  ["class_gaps", "springuur voor een klas", "springuren voor klassen"],
  ["class_late_starts", "lesuur dat een klas later begint", "lesuren dat een klas later begint"],
  ["teacher_gaps", "springuur voor een leerkracht", "springuren voor leerkrachten"],
  ["wishes_broken", "wens van een leerkracht niet gehaald", "wensen van leerkrachten niet gehaald"],
  ["spread", "vak twee keer op dezelfde dag", "keer een vak twee keer op dezelfde dag"],
  ["room_misses", "lesuur niet in het eigen lokaal", "lesuren niet in het eigen lokaal"],
];

/** Wat verandert er aan de kwaliteit? Bv. "1 springuur voor een klas erbij". */
export function scoreChanges(before: Score, after: Score): string[] {
  const out: string[] = [];
  for (const [metric, one, many] of metricNames) {
    const diff = (after[metric] ?? 0) - (before[metric] ?? 0);
    if (diff === 0) continue;
    const n = Math.abs(diff);
    out.push(`${n} ${n === 1 ? one : many} ${diff > 0 ? "erbij" : "minder"}`);
  }
  return out;
}

/** Kan deze les naar dit slot, en wat is het gevolg? Het antwoord op "Waarom niet?". */
export function checkMove(
  school: SchoolData,
  placements: Placement[],
  source: Placement,
  to: Slot,
  // Sleutels (les@dag-uur) van vastgezette lessen: die wisselen niet zomaar van plaats.
  pinned: Set<string> = new Set(),
  base?: { conflicts: Conflict[]; score: Score },
): MoveCheck {
  const lesson = school.lessons.find((l) => l.id === source.lesson_id);
  const closed = school.grid.closed.some((s) => s.day === to.day && s.period === to.period);
  if (!lesson || closed) {
    return { kind: "kan_niet", reasons: ["Op dat lesuur is er geen les."], move: null, delta: 0 };
  }
  const before = base ?? { conflicts: findConflicts(school, placements), score: scoreOf(school, placements) };
  const move = moveLesson(school, placements, source, to);

  const fixed = move.swapped.filter((s) => pinned.has(`${s.from.lesson_id}@${s.from.day}-${s.from.period}`));
  if (fixed.length > 0) {
    const names = fixed.map((s) => lessonLabel(school, school.lessons.find((l) => l.id === s.from.lesson_id)!));
    return {
      kind: "kan_niet",
      reasons: [`${[...new Set(names)].join(" en ")} staat daar vast. Maak die les eerst los.`],
      move: null,
      delta: 0,
    };
  }

  const known = new Set(before.conflicts.map((c) => c.message));
  const fresh = findConflicts(school, move.placements).filter((c) => !known.has(c.message));
  if (fresh.length > 0) {
    return { kind: "kan_niet", reasons: fresh.map((c) => c.message), move: null, delta: 0 };
  }
  const after = scoreOf(school, move.placements);
  const delta = after.penalty - before.score.penalty;
  const reasons = scoreChanges(before.score, after);
  if (move.swapped.length > 0) {
    const names = move.swapped.map((s) => lessonLabel(school, school.lessons.find((l) => l.id === s.from.lesson_id)!));
    reasons.unshift(`Wisselt van plaats met ${[...new Set(names)].join(" en ")}.`);
  }
  return { kind: delta > 0 ? "minder" : "goed", reasons, move, delta };
}

/** Alle mogelijke doelplekken voor één les, per slot ("dag-uur"). */
export function checkAllMoves(school: SchoolData, placements: Placement[], source: Placement, pinned: Set<string> = new Set()): Map<string, MoveCheck> {
  const base = { conflicts: findConflicts(school, placements), score: scoreOf(school, placements) };
  const out = new Map<string, MoveCheck>();
  school.grid.days.forEach((_, day) =>
    school.grid.periods.forEach((_, period) => {
      if (day === source.day && period === source.period) return;
      out.set(slotKey(day, period), checkMove(school, placements, source, { day, period }, pinned, base));
    }),
  );
  return out;
}
