// Een rooster narekenen in de browser: harde regels (conflicten), de kwaliteitsscore
// en het verplaatsen van een les. De regels en de score volgen de solver
// (solver/roostr_solver/solve.py); de test schedule-check.test.ts bewaakt dat.
import { blockLabel, blockSize, blockWord, looseUnits, pairsBlocks, sizeWord } from "./blocks";
import { canSwitchCampusAfter, suitableRooms, usesCampuses } from "./campuses";
import { lunchPeriods, lunchText } from "./lunch";
import { freeHalfDaysWanted, halfDays, inMoment, momentOf } from "./moments";
import type { SchoolData } from "./school-schema";
import type { Lesson, Placement, Room, SchoolClass, Score, Slot, TimeGrid } from "./types";
import { weightsOf } from "./weights";
import { inWeek, weekCount, weeksOf, weeksOverlap, type Week } from "./weeks";

export type Conflict = { code: string; message: string };


const slotKey = (day: number, period: number) => `${day}-${period}`;

/** 1 -> "1ste", 2 -> "2de", 8 -> "8ste". */
export function ordinal(n: number): string {
  return `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;
}

/** [4, 5] -> "lesuur 5 en 6". */
export function notPeriodsText(periods: number[]): string {
  const nums = [...new Set(periods)].sort((a, b) => a - b).map((p) => String(p + 1));
  if (nums.length <= 1) return `lesuur ${nums[0] ?? ""}`.trim();
  return `lesuur ${nums.slice(0, -1).join(", ")} en ${nums[nums.length - 1]}`;
}

/** [0, 2] -> "maandag en woensdag". */
export function notDaysText(grid: TimeGrid, days: number[]): string {
  const names = [...new Set(days)].sort((a, b) => a - b).map((d) => (grid.days[d] ?? `dag ${d + 1}`).toLowerCase());
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} en ${names[names.length - 1]}`;
}

/** Mag de les nooit op deze dag of dit lesuur staan? */
export function lessonBanned(lesson: Pick<Lesson, "not_days" | "not_periods">, day: number, period: number): boolean {
  return (lesson.not_days?.includes(day) ?? false) || (lesson.not_periods?.includes(period) ?? false);
}

/** Wat na "niet op" komt: "woensdag", "lesuur 5 en 6" of "woensdag en niet op lesuur 1". */
export function bannedText(grid: TimeGrid, lesson: Pick<Lesson, "not_days" | "not_periods">): string {
  const parts: string[] = [];
  if (lesson.not_days?.length) parts.push(notDaysText(grid, lesson.not_days));
  if (lesson.not_periods?.length) parts.push(notPeriodsText(lesson.not_periods));
  return parts.join(" en niet op ");
}

/** Per naam bij "aparte dag" de lessen van een klas, alleen groepen met minstens twee lessen. Een cluster telt één keer. */
export function dayGroups(school: Pick<SchoolData, "lessons">, classId: string): Map<string, Lesson[]> {
  const groups = new Map<string, Lesson[]>();
  const seen = new Set<string>();
  for (const lesson of school.lessons) {
    const name = (lesson.day_group ?? "").trim().toLowerCase();
    if (!name || !lesson.class_ids.includes(classId)) continue;
    if (lesson.cluster) {
      if (seen.has(`${name}\u0000${lesson.cluster}`)) continue;
      seen.add(`${name}\u0000${lesson.cluster}`);
    }
    groups.set(name, [...(groups.get(name) ?? []), lesson]);
  }
  for (const [name, members] of groups) if (members.length < 2) groups.delete(name);
  return groups;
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

/** Past dit lokaal bij de les? Soort, grootte, vaste lokalen en de campus van de klas (zie campuses.ts). */
export function roomSuits(school: SchoolData, lesson: Lesson, room: Room): boolean {
  return suitableRooms(school, lesson).some((r) => r.id === room.id);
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
function blockDays(grid: TimeGrid, placed: Placement[], size: number): number[] {
  const byDay = new Map<number, Map<number, string>>();
  for (const p of placed) {
    if (!byDay.has(p.day)) byDay.set(p.day, new Map());
    byDay.get(p.day)!.set(p.period, p.room_id);
  }
  const days: number[] = [];
  for (const [day, periods] of byDay) {
    for (const [period, room] of periods) {
      let run = true;
      for (let i = 1; i < size && run; i++) run = periods.get(period + i) === room && period + i - 1 !== grid.lunch_after;
      if (run) {
        days.push(day);
        break;
      }
    }
  }
  return days;
}

/** Dagen met twee blokken van deze les die elkaar niet overlappen (zoals _pair_days in solver/roostr_solver/scoring.py). */
function pairDays(grid: TimeGrid, placed: Placement[], size: number): number[] {
  const byDay = new Map<number, Map<number, string>>();
  for (const p of placed) {
    if (!byDay.has(p.day)) byDay.set(p.day, new Map());
    byDay.get(p.day)!.set(p.period, p.room_id);
  }
  const days: number[] = [];
  for (const [day, periods] of byDay) {
    const last = Math.max(...periods.keys());
    let blocks = 0;
    for (let period = Math.min(...periods.keys()); period <= last; ) {
      const room = periods.get(period);
      let run = room !== undefined;
      for (let i = 1; i < size && run; i++) run = periods.get(period + i) === room && period + i - 1 !== grid.lunch_after;
      if (run) {
        blocks++;
        period += size;
      } else period++;
    }
    if (blocks >= 2) days.push(day);
  }
  return days;
}

/** Per dag hoeveel lesuren een paar blokken op dezelfde dag als "één keer" laat tellen (zoals _block_savings in de solver). */
function pairSavings(grid: TimeGrid, lesson: Lesson, placed: Placement[]): Map<number, number> {
  const size = blockSize(lesson);
  const days = pairDays(grid, placed, size).slice(0, Math.floor((lesson.double_periods ?? 0) / 2));
  return new Map(days.map((day) => [day, 2 * (size - 1) + 1]));
}

/** Springuren en late starts op één dag, gegeven per lesuur of er les is. */
/** De langste reeks lesuren na elkaar op een dag; de middagpauze onderbreekt, een korte pauze niet. */
export function longestRun(grid: Pick<TimeGrid, "lunch_after">, busy: boolean[]): { first: number; length: number } {
  let best = { first: 0, length: 0 };
  let start = 0;
  let run = 0;
  busy.forEach((on, period) => {
    if (on) {
      if (run === 0) start = period;
      run++;
      if (run > best.length) best = { first: start, length: run };
    } else run = 0;
    if (period === grid.lunch_after) run = 0;
  });
  return best;
}

/** Zoveel springuren per week mag een leerkracht hebben voor teacher_many_gaps meetelt (TEACHER_GAP_LIMIT in feasibility.py). */
export const TEACHER_GAP_LIMIT = 4;

/** Springuren en lege lesuren voor de eerste les. Eén leeg lesuur van een verspringende middagpauze (`lunch`: plaatsen
 * in `busy`) is de pauze en telt niet als springuur, zoals `_gaps_of_day` in scoring.py. */
export function gapsOfDay(busy: boolean[], lunch: ReadonlySet<number> = new Set()): { gaps: number; late: number } {
  const first = busy.indexOf(true);
  if (first === -1) return { gaps: 0, late: 0 };
  const last = busy.lastIndexOf(true);
  let gaps = 0;
  let inLunch = false;
  for (let p = first + 1; p < last; p++) {
    if (busy[p]) continue;
    gaps++;
    if (lunch.has(p)) inLunch = true;
  }
  return { gaps: gaps - (inLunch ? 1 : 0), late: first };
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

/** Per leerkracht of klas: op welke lesuren is er les (in deze week)? */
function busyGrid(school: SchoolData, index: Index, kind: "teacher" | "class", id: string, week: Week | null = null): boolean[][] {
  const grid = school.grid.days.map(() => school.grid.periods.map(() => false));
  for (const p of index.known) {
    const lesson = index.lessons.get(p.lesson_id)!;
    if (!inWeek(lesson, week)) continue;
    if (!(kind === "teacher" ? lesson.teacher_ids : lesson.class_ids).includes(id)) continue;
    if (index.closed.has(slotKey(p.day, p.period))) continue;
    if (grid[p.day]?.[p.period] !== undefined) grid[p.day][p.period] = true;
  }
  return grid;
}

/** Strafpunten voor spreiding van één les: meer dan één keer per dag, een blokuur telt als één keer. */
function spreadOf(school: SchoolData, lesson: Lesson, placed: Placement[]): number {
  const blocks = lesson.double_periods ?? 0;
  const size = blockSize(lesson);
  if (looseUnits(lesson) > school.grid.days.length) return 0;
  const perDay = new Map<number, number>();
  for (const p of placed) perDay.set(p.day, (perDay.get(p.day) ?? 0) + 1);
  let excess = 0;
  for (const n of perDay.values()) excess += Math.max(0, n - 1);
  if (pairsBlocks(lesson)) return Math.max(0, excess - [...pairSavings(school.grid, lesson, placed).values()].reduce((a, b) => a + b, 0));
  return Math.max(0, excess - (size - 1) * Math.min(blocks, blockDays(school.grid, placed, size).length));
}

/**
 * Lesuren die het derde of een later uur van één les op dezelfde dag zijn. Telt alleen als
 * twee per dag kan volstaan; een blokuur telt als één keer, liefst op een dag met drie uren.
 */
function spreadHeavyOf(school: SchoolData, lesson: Lesson, placed: Placement[]): number {
  const blocks = lesson.double_periods ?? 0;
  const size = blockSize(lesson);
  if (looseUnits(lesson) > 2 * school.grid.days.length) return 0;
  const perDay = new Map<number, number>();
  for (const p of placed) perDay.set(p.day, (perDay.get(p.day) ?? 0) + 1);
  let heavy = 0;
  for (const n of perDay.values()) heavy += Math.max(0, n - 2);
  if (heavy === 0 || blocks === 0) return heavy;
  if (pairsBlocks(lesson)) {
    let saved = 0;
    for (const [day, save] of pairSavings(school.grid, lesson, placed)) saved += Math.max(0, perDay.get(day)! - 2) - Math.max(0, perDay.get(day)! - 2 - save);
    return heavy - saved;
  }
  // Een blok telt het liefst op de dag waar het de meeste derde uren wegwerkt.
  const saved = blockDays(school.grid, placed, size)
    .map((day) => Math.max(0, perDay.get(day)! - 2) - Math.max(0, perDay.get(day)! - 1 - size))
    .sort((a, b) => b - a);
  return heavy - saved.slice(0, blocks).reduce((a, b) => a + b, 0);
}

/**
 * Of "een vak op twee dagen na elkaar" telt voor deze les: alleen voor lessen die maar een paar keer per week
 * staan (2 keer, of 3 keer bij vijf dagen) en dus makkelijk een dag ertussen krijgen. Zoals next_day_applies in de solver.
 */
export function nextDayApplies(school: Pick<SchoolData, "grid">, lesson: Pick<Lesson, "hours" | "double_periods" | "block_size">): boolean {
  const days = school.grid.days.length;
  const units = looseUnits(lesson);
  return days >= 3 && units >= 2 && units <= Math.floor((days + 1) / 2);
}

/** Hoe vaak de les op twee dagen na elkaar staat (vrijdag en maandag tellen niet). */
function nextDaysOf(school: SchoolData, lesson: Lesson, placed: Placement[]): number {
  if (!nextDayApplies(school, lesson)) return 0;
  const on = new Set(placed.map((p) => p.day));
  return [...on].filter((d) => on.has(d + 1)).length;
}

/** Hoeveel verschillende lesuren een les minstens nodig heeft voor "elke dag op hetzelfde lesuur", of null (één uur per week). */
export function samePeriodFloor(lesson: Pick<Lesson, "hours" | "double_periods" | "block_size">): number | null {
  if (lesson.hours < 2) return null;
  return (lesson.double_periods ?? 0) > 0 ? (lesson.block_size ?? 2) : 1;
}

/** Extra lesuren van de dag waarop de les in de week staat, boven het minimum. */
function periodChangesOf(lesson: Lesson, placed: Placement[]): number {
  const floor = samePeriodFloor(lesson);
  if (floor === null || placed.length === 0) return 0;
  return Math.max(0, new Set(placed.map((p) => p.period)).size - floor);
}

/**
 * De lesuren die bezet moeten zijn voor een klas met busvervoer (full_days): per dag het eerste en het laatste
 * lesuur waarop de klas op school is. Leeg zonder busvervoer. Zelfde regel als full_day_ends in de rekendienst.
 */
export function fullDayEnds(grid: TimeGrid, cls: Pick<SchoolClass, "full_days" | "unavailable">): Slot[] {
  if (!cls.full_days) return [];
  const away = new Set([...(cls.unavailable ?? []), ...grid.closed].map((s) => slotKey(s.day, s.period)));
  const ends: Slot[] = [];
  grid.days.forEach((_, day) => {
    const present = grid.periods.map((_, period) => period).filter((period) => !away.has(slotKey(day, period)));
    if (present.length === 0) return;
    ends.push({ day, period: present[0] });
    if (present.length > 1) ends.push({ day, period: present[present.length - 1] });
  });
  return ends;
}

/** De lessen van een klas (in deze week) die haar klastitularis geeft; leeg zonder (bestaande) titularis. */
export function titularLessons(school: Pick<SchoolData, "teachers" | "lessons">, cls: Pick<SchoolClass, "id" | "titular_id">, week: Week | null): Lesson[] {
  const tid = cls.titular_id;
  if (!tid || !school.teachers.some((t) => t.id === tid)) return [];
  return school.lessons.filter((l) => l.class_ids.includes(cls.id) && l.teacher_ids.includes(tid) && inWeek(l, week));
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
  // Verplaatsingen: elke extra campus op één dag.
  campusTrips: number;
  // Dagen met maar één lesuur (de leerkracht komt voor één les naar school).
  singleDays: number;
  // Vrije halve dagen die de leerkracht vraagt (hoogstens zoveel als er zijn) en die niet gekregen.
  halfDaysWanted: number;
  halfDaysMissing: number;
  // Springuren boven TEACHER_GAP_LIMIT per week (alleen als teacher_many_gaps meetelt).
  manyGaps: number;
};
export type ClassReport = {
  id: string;
  name: string;
  hours: number;
  gaps: number;
  lateStarts: number;
  longestDay: number;
  repeats: number;
  // Lesuren die het derde of een later uur van hetzelfde vak op één dag zijn.
  triples: number;
  // Lesuren die niet in het vaste lokaal van deze klas staan.
  roomMisses: number;
  // Lesuren van een les met een voorkeur voor de voormiddag of namiddag die in het andere deel staan.
  momentMisses: number;
  // Keren dat een vak van 2 of 3 lesuren per week op twee dagen na elkaar staat.
  nextDays: number;
  // Extra lesuren van de dag waarop de vakken van deze klas staan (een vak liefst elke dag op hetzelfde lesuur).
  periodChanges: number;
  // Lesdagen die niet beginnen met een les van de klastitularis.
  titularMisses: number;
  // Lesuren waarop de klas liever geen les heeft, en hoeveel daarvan toch les hebben.
  wishes: number;
  wishesBroken: number;
  wishPenalty: number;
};
export type RoomReport = { id: string; name: string; type: string; used: number; open: number };
export type QualityReport = {
  // Met A- en B-weken: springuren, late starts en wensen zijn geteld over de twee weken samen;
  // lesuren, dagen en de langste dag zijn die van de drukste week.
  weeks: boolean;
  teachers: TeacherReport[];
  classes: ClassReport[];
  rooms: RoomReport[];
  score: Score;
  // Heeft minstens één leerkracht of klas een eigen lokaal? Zo niet, dan is die kolom overbodig.
  homeRooms: boolean;
  // Heeft de school meer dan één campus? Dan tellen verplaatsingen mee.
  campuses: boolean;
  // Heeft minstens één les een voorkeur voor de voormiddag of de namiddag?
  moments: boolean;
  // Minstens één leerkracht vraagt vrije halve dagen.
  freeHalfDays: boolean;
  // Minstens één klas heeft lesuren waarop ze liever geen les heeft.
  classWishes: boolean;
  // Telt "een vak elke dag op hetzelfde lesuur" mee (gewicht groter dan 0)?
  samePeriod: boolean;
  // Telt "de dag begint bij de klastitularis" mee (gewicht groter dan 0)?
  titular: boolean;
  // Telt de school veel springuren voor één leerkracht mee?
  manyGaps: boolean;
};

export function qualityReport(school: SchoolData, placements: Placement[]): QualityReport {
  const index = indexOf(school, placements);
  const weeks = weeksOf(school);
  // Een les van elke week telt in een A/B-rooster in beide weken mee.
  const spread = new Map(
    school.lessons.map((l) => [l.id, weekCount(school, l) * spreadOf(school, l, index.byLesson.get(l.id) ?? [])]),
  );

  // Lesuren buiten het eigen lokaal, geteld bij de leerkracht of klas van wie het lokaal is.
  const spreadHeavy = new Map(
    school.lessons.map((l) => [l.id, weekCount(school, l) * spreadHeavyOf(school, l, index.byLesson.get(l.id) ?? [])]),
  );
  const nextDays = new Map(
    school.lessons.map((l) => [l.id, weekCount(school, l) * nextDaysOf(school, l, index.byLesson.get(l.id) ?? [])]),
  );
  // Alleen als de school "een vak elke dag op hetzelfde lesuur" laat meetellen (standaard niet).
  const samePeriod = weightsOf(school).lesson_same_period > 0;
  const periodChanges = new Map(
    school.lessons.map((l) => [l.id, samePeriod ? weekCount(school, l) * periodChangesOf(l, index.byLesson.get(l.id) ?? []) : 0]),
  );
  const roomMisses = new Map<string, number>();
  for (const lesson of school.lessons) {
    const home = preferredRoom(school, lesson);
    if (!home) continue;
    const missed = weekCount(school, lesson) * (index.byLesson.get(lesson.id) ?? []).filter((p) => p.room_id !== home.roomId).length;
    const k = `${home.owner}:${home.ownerId}`;
    roomMisses.set(k, (roomMisses.get(k) ?? 0) + missed);
  }

  // Lesuren buiten het deel van de dag dat een les liefst heeft ("alleen" is een harde regel).
  const momentMisses = new Map<string, number>();
  for (const lesson of school.lessons) {
    const { part, strict } = momentOf(lesson);
    if (!part || strict) continue;
    const placed = (index.byLesson.get(lesson.id) ?? []).filter((p) => !index.closed.has(slotKey(p.day, p.period)));
    momentMisses.set(lesson.id, weekCount(school, lesson) * placed.filter((p) => !inMoment(school.grid, lesson, p.period)).length);
  }

  // Verplaatsingen: per leerkracht, week en dag de campussen waar er les is (volgens het lokaal).
  const campuses = usesCampuses(school);
  const campusOfRoom = new Map(school.rooms.filter((r) => r.campus).map((r) => [r.id, r.campus!]));
  const tripsOf = (teacherId: string, week: Week | null): number => {
    if (!campuses) return 0;
    const perDay = new Map<number, Set<string>>();
    for (const p of index.known) {
      const lesson = index.lessons.get(p.lesson_id)!;
      const campus = campusOfRoom.get(p.room_id);
      if (!campus || !inWeek(lesson, week) || !lesson.teacher_ids.includes(teacherId) || index.closed.has(slotKey(p.day, p.period))) continue;
      if (!perDay.has(p.day)) perDay.set(p.day, new Set());
      perDay.get(p.day)!.add(campus);
    }
    return [...perDay.values()].reduce((sum, set) => sum + set.size - 1, 0);
  };

  const total = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const lunch = new Set(lunchPeriods(school.grid));
  const manyGapsOn = weightsOf(school).teacher_many_gaps > 0;
  const day0 = school.grid.periods;
  const halves = halfDays(school.grid);
  const teachers = school.teachers.map((t): TeacherReport => {
    const wantedHalves = freeHalfDaysWanted(school.grid, t);
    const perWeek = weeks.map((week) => {
      const grid = busyGrid(school, index, "teacher", t.id, week);
      const perDay = grid.map((day) => day.filter(Boolean).length);
      const broken = t.wishes.filter((w) => grid[w.slot.day]?.[w.slot.period]);
      return {
        hours: total(perDay),
        days: perDay.filter((n) => n > 0).length,
        gaps: total(grid.map((day) => gapsOfDay(day, lunch).gaps)),
        longestDay: Math.max(0, ...perDay),
        wishesBroken: broken.length,
        wishPenalty: total(broken.map((w) => w.weight)),
        campusTrips: tripsOf(t.id, week),
        singleDays: perDay.filter((n) => n === 1).length,
        halfDaysMissing: wantedHalves ? Math.max(0, wantedHalves - halves.filter((half) => !half.some(([d, p]) => grid[d]?.[p])).length) : 0,
      };
    });
    return {
      id: t.id,
      name: t.name,
      hours: Math.max(...perWeek.map((w) => w.hours)),
      days: Math.max(...perWeek.map((w) => w.days)),
      gaps: total(perWeek.map((w) => w.gaps)),
      longestDay: Math.max(...perWeek.map((w) => w.longestDay)),
      wishes: t.wishes.length,
      wishesBroken: total(perWeek.map((w) => w.wishesBroken)),
      wishPenalty: total(perWeek.map((w) => w.wishPenalty)),
      roomMisses: roomMisses.get(`teacher:${t.id}`) ?? 0,
      campusTrips: total(perWeek.map((w) => w.campusTrips)),
      singleDays: total(perWeek.map((w) => w.singleDays)),
      halfDaysWanted: wantedHalves,
      halfDaysMissing: total(perWeek.map((w) => w.halfDaysMissing)),
      manyGaps: manyGapsOn ? total(perWeek.map((w) => Math.max(0, w.gaps - TEACHER_GAP_LIMIT))) : 0,
    };
  });

  // De dag begint liefst bij de klastitularis (alleen als de school dat laat meetellen).
  const titularOn = weightsOf(school).titular_first > 0;
  const classes = school.classes.map((c): ClassReport => {
    // Lesuren waarop de klas niet op school is, vallen weg: geen springuur, geen late start.
    const away = new Set((c.unavailable ?? []).map((s) => slotKey(s.day, s.period)));
    const kept = (d: number) => day0.map((_, p) => p).filter((p) => !away.has(slotKey(d, p)));
    const present = (day: boolean[], d: number) => kept(d).map((p) => day[p]);
    const lunchAt = (d: number) => new Set(kept(d).flatMap((p, i) => (lunch.has(p) ? [i] : [])));
    const perWeek = weeks.map((week) => {
      const grid = busyGrid(school, index, "class", c.id, week);
      const perDay = grid.map((day) => day.filter(Boolean).length);
      const days = grid.map((day, d) => gapsOfDay(present(day, d), lunchAt(d)));
      const broken = (c.wishes ?? []).filter((w) => grid[w.slot.day]?.[w.slot.period]);
      const own = titularOn ? titularLessons(school, c, week) : [];
      const titularMisses = own.length
        ? grid.filter((day, d) => {
            const first = day.indexOf(true);
            return first >= 0 && !own.some((l) => (index.byLesson.get(l.id) ?? []).some((p) => p.day === d && p.period === first));
          }).length
        : 0;
      return {
        titularMisses,
        hours: total(perDay),
        gaps: total(days.map((d) => d.gaps)),
        lateStarts: total(days.map((d) => d.late)),
        longestDay: Math.max(0, ...perDay),
        wishesBroken: broken.length,
        wishPenalty: total(broken.map((w) => w.weight)),
      };
    });
    return {
      id: c.id,
      name: c.name,
      hours: Math.max(...perWeek.map((w) => w.hours)),
      gaps: total(perWeek.map((w) => w.gaps)),
      lateStarts: total(perWeek.map((w) => w.lateStarts)),
      longestDay: Math.max(...perWeek.map((w) => w.longestDay)),
      repeats: school.lessons.filter((l) => l.class_ids.includes(c.id)).reduce((sum, l) => sum + (spread.get(l.id) ?? 0), 0),
      triples: school.lessons.filter((l) => l.class_ids.includes(c.id)).reduce((sum, l) => sum + (spreadHeavy.get(l.id) ?? 0), 0),
      roomMisses: roomMisses.get(`class:${c.id}`) ?? 0,
      momentMisses: school.lessons.filter((l) => l.class_ids.includes(c.id)).reduce((sum, l) => sum + (momentMisses.get(l.id) ?? 0), 0),
      nextDays: school.lessons.filter((l) => l.class_ids.includes(c.id)).reduce((sum, l) => sum + (nextDays.get(l.id) ?? 0), 0),
      periodChanges: school.lessons.filter((l) => l.class_ids.includes(c.id)).reduce((sum, l) => sum + (periodChanges.get(l.id) ?? 0), 0),
      wishes: (c.wishes ?? []).length,
      wishesBroken: total(perWeek.map((w) => w.wishesBroken)),
      wishPenalty: total(perWeek.map((w) => w.wishPenalty)),
      titularMisses: total(perWeek.map((w) => w.titularMisses)),
    };
  });

  const open = school.grid.days.length * school.grid.periods.length - index.closed.size;
  const rooms = school.rooms.map((r): RoomReport => ({
    id: r.id,
    name: r.name,
    type: r.type,
    // In de drukste week.
    used: Math.max(
      ...weeks.map(
        (week) =>
          new Set(
            index.known.filter((p) => p.room_id === r.id && inWeek(index.lessons.get(p.lesson_id)!, week)).map((p) => slotKey(p.day, p.period)),
          ).size,
      ),
    ),
    open,
  }));

  const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0);
  const score: Score = {
    class_gaps: sum(classes, (c) => c.gaps),
    class_late_starts: sum(classes, (c) => c.lateStarts),
    teacher_gaps: sum(teachers, (t) => t.gaps),
    spread: [...spread.values()].reduce((a, b) => a + b, 0),
    spread_heavy: [...spreadHeavy.values()].reduce((a, b) => a + b, 0),
    wishes_broken: sum(teachers, (t) => t.wishesBroken) + sum(classes, (c) => c.wishesBroken),
    room_misses: [...roomMisses.values()].reduce((a, b) => a + b, 0),
    campus_trips: sum(teachers, (t) => t.campusTrips),
    moment_misses: [...momentMisses.values()].reduce((a, b) => a + b, 0),
    single_days: sum(teachers, (t) => t.singleDays),
    free_half_days_missing: sum(teachers, (t) => t.halfDaysMissing),
    many_gaps: sum(teachers, (t) => t.manyGaps),
    next_days: [...nextDays.values()].reduce((a, b) => a + b, 0),
    period_changes: [...periodChanges.values()].reduce((a, b) => a + b, 0),
    titular_misses: sum(classes, (c) => c.titularMisses),
    penalty: 0,
  };
  // De gewichten die de school koos, anders de standaard van de solver.
  const weights = weightsOf(school);
  score.penalty =
    weights.class_gap * score.class_gaps +
    weights.class_late_start * score.class_late_starts +
    weights.teacher_gap * score.teacher_gaps +
    weights.spread * score.spread +
    weights.spread_heavy * (score.spread_heavy ?? 0) +
    weights.wish * (sum(teachers, (t) => t.wishPenalty) + sum(classes, (c) => c.wishPenalty)) +
    weights.home_room * score.room_misses +
    weights.campus_trip * (score.campus_trips ?? 0) +
    weights.lesson_moment * (score.moment_misses ?? 0) +
    weights.teacher_single_day * (score.single_days ?? 0) +
    weights.lesson_next_day * (score.next_days ?? 0) +
    weights.lesson_same_period * (score.period_changes ?? 0) +
    weights.titular_first * (score.titular_misses ?? 0) +
    weights.teacher_free_half_day * (score.free_half_days_missing ?? 0) +
    weights.teacher_many_gaps * (score.many_gaps ?? 0);
  return { weeks: weeks.length > 1, teachers, classes, rooms, score, homeRooms: roomMisses.size > 0, campuses, moments: momentMisses.size > 0, freeHalfDays: school.teachers.some((t) => (t.free_half_days ?? 0) > 0), classWishes: school.classes.some((c) => (c.wishes ?? []).length > 0), samePeriod, titular: titularOn, manyGaps: manyGapsOn };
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

  const weeks = weeksOf(school);
  const teacherAt = new Map<string, string[]>();
  const classAt = new Map<string, string[]>();
  const roomAt = new Map<string, string[]>();
  const push = (map: Map<string, string[]>, k: string, v: string) => map.set(k, [...(map.get(k) ?? []), v]);
  // Een regel die per week geldt: de melding komt één keer als ze in beide weken hetzelfde
  // is, en anders met de week erbij.
  const addPerWeek = (code: string, messageIn: (week: Week | null, index: number) => string | null) => {
    const found = weeks.map(messageIn);
    if (found.every((m) => m !== null && m === found[0])) return add(code, found[0]!);
    found.forEach((m, i) => {
      if (m !== null) add(code, weeks[i] ? `${m} Dat is in week ${weeks[i]}.` : m);
    });
  };

  for (const p of index.known) {
    const lesson = index.lessons.get(p.lesson_id)!;
    const where = slotName(grid, p.day, p.period);
    const k = slotKey(p.day, p.period);
    if (p.day >= grid.days.length || p.period >= grid.periods.length || index.closed.has(k)) {
      add("gesloten", `${label(lesson)} staat op ${where}, maar dan is er geen les.`);
    }
    if (lessonBanned(lesson, p.day, p.period)) {
      add("niet_op", `${label(lesson)} staat op ${where}, maar mag niet op ${bannedText(grid, lesson)}.`);
    }
    const moment = momentOf(lesson);
    if (moment.strict && !inMoment(grid, lesson, p.period)) {
      add("moment", `${label(lesson)} staat op ${where}, maar mag alleen in de ${moment.part} staan.`);
    }
    const room = rooms.get(p.room_id);
    if (!room) add("lokaal_bestaat_niet", `${label(lesson)} staat in een lokaal dat niet meer bestaat.`);
    else if (room.type !== lesson.room_type) {
      add("lokaal_soort", `${label(lesson)} heeft een lokaal van de soort ${lesson.room_type} nodig; ${room.name} is dat niet.`);
    } else if (!roomSuits(school, lesson, room)) {
      const expected = suitableRooms(school, lesson)[0]?.campus;
      // Juiste soort en groot genoeg, maar op de andere campus dan de klas.
      const wrongCampus = !lesson.room_ids?.length && !!expected && !!room.campus && room.campus !== expected && room.capacity >= lessonSize(school, lesson);
      if (wrongCampus) add("lokaal_campus", `${label(lesson)} hoort op campus ${expected}; ${room.name} ligt op campus ${room.campus}.`);
      else add("lokaal_past_niet", `${room.name} past niet voor ${label(lesson)} (te klein of niet toegelaten).`);
    }
    if (room?.unavailable?.some((s) => s.day === p.day && s.period === p.period)) {
      add("lokaal_dicht", `${label(lesson)} kan niet op ${where}: ${room.name} is dan niet beschikbaar.`);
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
      const c = classes.get(cid);
      if (c?.unavailable?.some((s) => s.day === p.day && s.period === p.period)) {
        add("klas_afwezig", `${label(lesson)} kan niet op ${where}: klas ${c.name} is dan niet op school.`);
      }
      push(classAt, `${cid}@${k}`, lesson.id);
    }
  }

  const whereOf = (k: string) => {
    const [day, period] = k.split("@")[1].split("-").map(Number);
    return slotName(grid, day, period);
  };
  // Een A-les en een B-les mogen samen op een lesuur staan: tellen per week.
  const inThatWeek = (ids: string[], week: Week | null) => ids.filter((id) => inWeek(index.lessons.get(id)!, week));
  for (const [k, ids] of teacherAt) {
    if (ids.length < 2) continue;
    addPerWeek("leerkracht_dubbel", (week) => {
      const active = inThatWeek(ids, week);
      return active.length > 1 ? `${teachers.get(k.split("@")[0])!.name} heeft op ${whereOf(k)} al les: ${both(active)}.` : null;
    });
  }
  for (const [k, ids] of classAt) {
    if (ids.length < 2) continue;
    addPerWeek("klas_dubbel", (week) => {
      const active = inThatWeek(ids, week);
      // Lessen uit dezelfde cluster staan tegelijk en tellen als één les.
      const groups = new Set(active.map((id) => index.lessons.get(id)!.cluster || id));
      return groups.size > 1 ? `Klas ${classes.get(k.split("@")[0])?.name ?? "?"} heeft op ${whereOf(k)} al les: ${both(active)}.` : null;
    });
  }
  for (const [k, ids] of roomAt) {
    if (ids.length < 2) continue;
    addPerWeek("lokaal_dubbel", (week) => {
      const active = inThatWeek(ids, week);
      return active.length > 1 ? `${rooms.get(k.split("@")[0])?.name ?? "Het lokaal"} is op ${whereOf(k)} al bezet: ${both(active)}.` : null;
    });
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
    const size = blockSize(lesson);
    if (pairsBlocks(lesson) && placed.length === lesson.hours && pairDays(grid, placed, size).length < Math.floor(blocks / 2)) {
      add(
        "blokuur",
        `${label(lesson)} heeft ${blockLabel(blocks, size)} nodig, telkens twee op dezelfde dag: ${sizeWord(size)} lesuren na elkaar in hetzelfde lokaal, niet over de middag.`,
      );
    } else if (!pairsBlocks(lesson) && blocks > 0 && placed.length === lesson.hours && blockDays(grid, placed, size).length < blocks) {
      add(
        "blokuur",
        `${label(lesson)} heeft ${blocks === 1 ? `een ${blockWord(1, size)}` : blockLabel(blocks, size)} nodig: ${sizeWord(size)} lesuren na elkaar in hetzelfde lokaal, niet over de middag.`,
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
    if (new Set(members.map((m) => m.week ?? null)).size > 1) {
      add("cluster_week", `De lessen van cluster ${name} moeten in dezelfde week staan: allemaal elke week, allemaal week A of allemaal week B.`);
    }
  }

  for (const t of school.teachers) {
    if (t.max_days_per_week == null) continue;
    const n = t.max_days_per_week;
    addPerWeek("leerkracht_max_dagen", (week) => {
      const days = busyGrid(school, index, "teacher", t.id, week).filter((day) => day.some(Boolean)).length;
      return days > n ? `${t.name} heeft op ${days} dagen les, maar komt maximaal ${n} ${n === 1 ? "dag" : "dagen"} per week.` : null;
    });
  }
  const perDay = (kind: "teacher" | "class", id: string, week: Week | null) =>
    busyGrid(school, index, kind, id, week).map((day) => day.filter(Boolean).length);
  for (const t of school.teachers) {
    if (t.max_periods_per_day == null) continue;
    grid.days.forEach((dayName, d) =>
      addPerWeek("leerkracht_max_per_dag", (week) => {
        const n = perDay("teacher", t.id, week)[d];
        return n > t.max_periods_per_day! ? `${t.name} heeft op ${dayName.toLowerCase()} ${n} lesuren, maar maximaal ${t.max_periods_per_day} per dag.` : null;
      }),
    );
  }
  for (const t of school.teachers) {
    const most = t.max_consecutive;
    if (most == null) continue;
    grid.days.forEach((dayName, d) =>
      addPerWeek("leerkracht_na_elkaar", (week) => {
        const run = longestRun(grid, busyGrid(school, index, "teacher", t.id, week)[d] ?? []);
        if (run.length <= most) return null;
        return `${t.name} heeft op ${dayName.toLowerCase()} ${run.length} lesuren na elkaar (het ${ordinal(run.first + 1)} tot en met het ${ordinal(run.first + run.length)} uur), maar hoogstens ${most}.`;
      }),
    );
  }
  // Minstens zoveel lesuren op een dag waarop de leerkracht les heeft.
  for (const t of school.teachers) {
    const least = t.min_periods_per_day ?? 0;
    if (least <= 1) continue;
    grid.days.forEach((dayName, d) =>
      addPerWeek("leerkracht_min_per_dag", (week) => {
        const n = (busyGrid(school, index, "teacher", t.id, week)[d] ?? []).filter(Boolean).length;
        if (n === 0 || n >= least) return null;
        return `${t.name} heeft op ${dayName.toLowerCase()} maar ${n} ${n === 1 ? "lesuur" : "lesuren"}; op een lesdag moeten er minstens ${least} staan.`;
      }),
    );
  }
  for (const c of school.classes) {
    if (c.max_periods_per_day == null) continue;
    grid.days.forEach((dayName, d) =>
      addPerWeek("klas_max_per_dag", (week) => {
        const n = perDay("class", c.id, week)[d];
        return n > c.max_periods_per_day! ? `Klas ${c.name} heeft op ${dayName.toLowerCase()} ${n} lesuren, maar maximaal ${c.max_periods_per_day} per dag.` : null;
      }),
    );
  }
  // Verspringende middagpauze: elke klas en leerkracht houdt elke dag een lesuur van het venster vrij.
  const lunchWindow = lunchPeriods(grid);
  if (lunchWindow.length > 0) {
    const who: [kind: "class" | "teacher", id: string, label: string][] = [
      ...school.classes.map((c): ["class", string, string] => ["class", c.id, `Klas ${c.name}`]),
      ...school.teachers.map((t): ["teacher", string, string] => ["teacher", t.id, t.name]),
    ];
    for (const [kind, id, label] of who) {
      grid.days.forEach((dayName, d) =>
        addPerWeek("middagpauze", (week) => {
          const busy = busyGrid(school, index, kind, id, week)[d] ?? [];
          if (!lunchWindow.every((p) => busy[p])) return null;
          return `${label} heeft op ${dayName.toLowerCase()} les in ${lunchText(lunchWindow)} en dus geen middagpauze.`;
        }),
      );
    }
  }
  // Busvervoer: elke dag les op het eerste en het laatste lesuur waarop de klas op school is.
  for (const c of school.classes) {
    const ends = fullDayEnds(grid, c);
    if (ends.length === 0) continue;
    grid.days.forEach((dayName, d) =>
      addPerWeek("hele_dag", (week) => {
        const busy = busyGrid(school, index, "class", c.id, week)[d] ?? [];
        const empty = ends.filter((s) => s.day === d && !busy[s.period]).map((s) => `het ${ordinal(s.period + 1)}`);
        if (empty.length === 0) return null;
        return `Klas ${c.name} komt met de bus en blijft de hele dag, maar heeft op ${dayName.toLowerCase()} geen les ${empty.join(" en ")} lesuur.`;
      }),
    );
  }
  // Aparte dag: lessen van een klas in dezelfde groep (bv. LO en zwemmen) nooit op dezelfde dag.
  for (const c of school.classes) {
    const groups = dayGroups(school, c.id);
    if (groups.size === 0) continue;
    for (const [name, members] of groups) {
      const ids = new Set(members.map((l) => l.id));
      grid.days.forEach((dayName, d) =>
        addPerWeek("aparte_dag", (week) => {
          const here = new Map<string, Lesson>();
          for (const p of index.known) {
            const lesson = index.lessons.get(p.lesson_id)!;
            if (p.day !== d || !ids.has(lesson.id) || !inWeek(lesson, week)) continue;
            here.set(lesson.cluster || lesson.id, lesson);
          }
          if (here.size < 2) return null;
          const subjects = [...new Set([...here.values()].map((l) => l.subject))];
          const text = subjects.length === 1 ? subjects[0] : `${subjects.slice(0, -1).join(", ")} en ${subjects[subjects.length - 1]}`;
          return `${text} van ${c.name} staan allebei op ${dayName.toLowerCase()}, maar horen op een aparte dag ("${name}").`;
        }),
      );
    }
  }
  // Campussen: geen twee lesuren na elkaar op een andere campus, tenzij er tijd is om te wisselen.
  if (usesCampuses(school)) {
    const campusOfRoom = new Map(school.rooms.filter((r) => r.campus).map((r) => [r.id, r.campus!]));
    const whoIsWhere = (week: Week | null) => {
      const at = new Map<string, Map<string, string>>(); // wie -> lesuur -> campus
      for (const p of index.known) {
        const lesson = index.lessons.get(p.lesson_id)!;
        const campus = campusOfRoom.get(p.room_id);
        if (!campus || !inWeek(lesson, week)) continue;
        for (const who of [...lesson.teacher_ids.map((id) => `t:${id}`), ...lesson.class_ids.map((id) => `c:${id}`)]) {
          if (!at.has(who)) at.set(who, new Map());
          at.get(who)!.set(slotKey(p.day, p.period), campus);
        }
      }
      return at;
    };
    const perWeek = weeks.map(whoIsWhere);
    const everyone = [...school.teachers.map((t) => [`t:${t.id}`, t.name] as const), ...school.classes.map((c) => [`c:${c.id}`, `Klas ${c.name}`] as const)];
    for (const [who, name] of everyone) {
      grid.days.forEach((dayName, day) => {
        for (let period = 0; period < grid.periods.length - 1; period++) {
          if (canSwitchCampusAfter(grid, period)) continue;
          addPerWeek("campus_wissel", (_, i) => {
            const here = perWeek[i].get(who)?.get(slotKey(day, period));
            const next = perWeek[i].get(who)?.get(slotKey(day, period + 1));
            if (!here || !next || here === next) return null;
            return `${name} heeft op ${dayName.toLowerCase()} het ${ordinal(period + 1)} uur les op campus ${here} en het ${ordinal(period + 2)} uur op campus ${next}: daartussen is geen tijd om van campus te wisselen.`;
          });
        }
      });
    }
  }

  // De meest rechtstreekse oorzaak eerst; dat is de volgorde waarin we ze uitleggen.
  return [...out.values()].sort((a, b) => rank(a.code) - rank(b.code));
}

const order = ["gesloten", "moment", "niet_beschikbaar", "klas_afwezig", "leerkracht_dubbel", "klas_dubbel", "lokaal_dubbel", "lokaal_soort", "lokaal_campus", "lokaal_past_niet", "campus_wissel"];
const rank = (code: string) => (order.includes(code) ? order.indexOf(code) : order.length);

// ── Een les verplaatsen ─────────────────────────────────────────────────────

const samePlace = (a: Placement, b: { lesson_id: string; day: number; period: number }) =>
  a.lesson_id === b.lesson_id && a.day === b.day && a.period === b.period;

export type Move = {
  placements: Placement[];
  // Waar de versleepte les (en de lessen uit dezelfde cluster) nu staat.
  moved: Placement[];
  // Waar die lesuren eerst stonden, in dezelfde volgorde als `moved`.
  from: Placement[];
  // Lessen die van plaats wisselden: van de doelplek naar de oude plek.
  swapped: { from: Placement; to: Placement }[];
};

/**
 * De lesuren die samen met dit lesuur een blok vormen, op volgorde: dezelfde lesopdracht,
 * na elkaar in hetzelfde lokaal, niet over de middag. Zonder blok alleen het lesuur zelf.
 */
export function blockOf(school: SchoolData, placements: Placement[], source: Placement): Placement[] {
  const lesson = school.lessons.find((l) => l.id === source.lesson_id);
  if (!lesson || !(lesson.double_periods ?? 0)) return [source];
  const sameDay = new Map(
    placements.filter((p) => p.lesson_id === source.lesson_id && p.day === source.day && p.room_id === source.room_id).map((p) => [p.period, p]),
  );
  const run = [sameDay.get(source.period) ?? source];
  for (let period = source.period - 1; sameDay.has(period) && period !== school.grid.lunch_after; period--) run.unshift(sameDay.get(period)!);
  for (let period = source.period + 1; sameDay.has(period) && period - 1 !== school.grid.lunch_after; period++) run.push(sameDay.get(period)!);
  return run.length >= blockSize(lesson) ? run : [source];
}

/**
 * Verplaatst één lesuur naar een ander slot, of met `whole` het hele blok waar het lesuur
 * in zit: het gekozen lesuur komt op het doel en de rest van het blok schuift mee.
 * Lessen uit dezelfde cluster gaan mee. Staat er op de doelplek al een les van dezelfde
 * klas of leerkracht, dan wisselen die van plaats. Een les gaat naar haar eigen lokaal als
 * dat vrij is, houdt anders haar lokaal, en krijgt een ander passend vrij lokaal als ook
 * dat bezet is. Een blok blijft in één lokaal.
 */
export function moveLesson(school: SchoolData, placements: Placement[], source: Placement, to: Slot, whole = false): Move {
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const groupOf = (p: Placement): Placement[] => {
    const cluster = lessons.get(p.lesson_id)?.cluster;
    if (!cluster) return placements.filter((q) => samePlace(q, p));
    return placements.filter((q) => q.day === p.day && q.period === p.period && lessons.get(q.lesson_id)?.cluster === cluster);
  };

  // Elk lesuur van het blok met zijn oude en zijn nieuwe plek.
  const unit = whole ? blockOf(school, placements, source) : [source];
  const steps = unit.map((p) => ({
    from: { day: p.day, period: p.period },
    to: { day: to.day, period: to.period + p.period - source.period },
    going: groupOf(p),
  }));
  const goingSet = new Set(steps.flatMap((step) => step.going));
  // Wie op een doelplek in de weg staat, gaat naar een plek die vrijkomt. Schuift een blok
  // één lesuur op, dan komt alleen het eerste lesuur vrij en is alleen het laatste nieuw.
  const sourceKeys = new Set(steps.map((step) => slotKey(step.from.day, step.from.period)));
  const targetKeys = new Set(steps.map((step) => slotKey(step.to.day, step.to.period)));
  const vacated = steps.filter((step) => !targetKeys.has(slotKey(step.from.day, step.from.period))).map((step) => step.from);
  const fresh = steps.filter((step) => !sourceKeys.has(slotKey(step.to.day, step.to.period))).map((step) => slotKey(step.to.day, step.to.period));
  const coming: { placement: Placement; back: Slot }[] = [];
  const isComing = (p: Placement) => coming.some((c) => c.placement === p);
  for (const step of steps) {
    const mine = step.going.map((p) => lessons.get(p.lesson_id)).filter((l): l is Lesson => !!l);
    const back = vacated[fresh.indexOf(slotKey(step.to.day, step.to.period))] ?? step.from;
    for (const p of placements) {
      if (p.day !== step.to.day || p.period !== step.to.period || goingSet.has(p) || isComing(p)) continue;
      const lesson = lessons.get(p.lesson_id);
      if (!lesson) continue;
      // Een les van de andere week staat niet in de weg: een A-les en een B-les delen een lesuur.
      const clash = mine.some(
        (own) =>
          weeksOverlap(own, lesson) &&
          (lesson.teacher_ids.some((t) => own.teacher_ids.includes(t)) || lesson.class_ids.some((c) => own.class_ids.includes(c))),
      );
      if (clash) for (const q of groupOf(p)) if (!isComing(q)) coming.push({ placement: q, back });
    }
  }

  const rest = placements.filter((p) => !goingSet.has(p) && !isComing(p));
  // Bezette lokalen per lesuur en per week.
  const weeks = weeksOf(school);
  const roomKeys = (roomId: string, k: string, lesson: Lesson | undefined) =>
    weeks.filter((week) => !lesson || inWeek(lesson, week)).map((week) => `${roomId}@${k}@${week ?? ""}`);
  const taken = new Set(rest.flatMap((p) => roomKeys(p.room_id, slotKey(p.day, p.period), lessons.get(p.lesson_id))));
  // Een lokaal dat elke week op een lesuur dicht is, is dan voor niemand vrij.
  for (const r of school.rooms) for (const s of r.unavailable ?? []) for (const key of roomKeys(r.id, slotKey(s.day, s.period), undefined)) taken.add(key);
  const place = (p: Placement, slot: Slot): Placement => {
    const lesson = lessons.get(p.lesson_id);
    const k = slotKey(slot.day, slot.period);
    const busy = (roomId: string) => roomKeys(roomId, k, lesson).some((key) => taken.has(key));
    let room = p.room_id;
    // Het eigen lokaal gaat voor als het vrij is. Een blokuur houdt liever haar lokaal: beide uren horen samen.
    const home = lesson && !lesson.double_periods ? preferredRoom(school, lesson)?.roomId : undefined;
    if (home && !busy(home)) room = home;
    else if (busy(room) && lesson) {
      room = school.rooms.find((r) => roomSuits(school, lesson, r) && !busy(r.id))?.id ?? room;
    }
    for (const key of roomKeys(room, k, lesson)) taken.add(key);
    return { lesson_id: p.lesson_id, day: slot.day, period: slot.period, room_id: room };
  };
  // Een heel blok krijgt één lokaal dat op al zijn lesuren vrij is.
  const placeRun = (run: { p: Placement; slot: Slot }[]): Placement[] => {
    const lesson = lessons.get(run[0].p.lesson_id);
    const busy = (roomId: string) => run.some(({ slot }) => roomKeys(roomId, slotKey(slot.day, slot.period), lesson).some((key) => taken.has(key)));
    let room = run[0].p.room_id;
    if (busy(room) && lesson) room = school.rooms.find((r) => roomSuits(school, lesson, r) && !busy(r.id))?.id ?? room;
    for (const { slot } of run) for (const key of roomKeys(room, slotKey(slot.day, slot.period), lesson)) taken.add(key);
    return run.map(({ p, slot }) => ({ lesson_id: p.lesson_id, day: slot.day, period: slot.period, room_id: room }));
  };

  const from: Placement[] = [];
  const moved: Placement[] = [];
  const pairs = steps.flatMap((step) => step.going.map((p) => ({ p, slot: step.to })));
  for (const lessonId of new Set(pairs.map((pair) => pair.p.lesson_id))) {
    const run = pairs.filter((pair) => pair.p.lesson_id === lessonId);
    const together = run.length > 1 && run.every((pair) => pair.p.room_id === run[0].p.room_id);
    from.push(...run.map((pair) => pair.p));
    moved.push(...(together ? placeRun(run) : run.map((pair) => place(pair.p, pair.slot))));
  }
  const swapped = coming.map((c) => ({ from: c.placement, to: place(c.placement, c.back) }));
  const next = [...rest, ...moved, ...swapped.map((s) => s.to)].sort(
    (a, b) => a.day - b.day || a.period - b.period || a.lesson_id.localeCompare(b.lesson_id),
  );
  return { placements: next, moved, from, swapped };
}

export type MoveCheck = {
  // goed: kan zonder strafpunten erbij. minder: kan, maar het rooster wordt er minder goed van.
  kind: "goed" | "minder" | "kan_niet";
  reasons: string[];
  move: Move | null;
  // Verschil in strafpunten (positief = slechter).
  delta: number;
  // Kan niet omdat er een regel breekt: zo zou de verplaatsing er toch uitzien ("Toch verplaatsen").
  // Niet als de les buiten de dag valt, op een gesloten lesuur of op een vastgezette les.
  forced?: Move;
};

const metricNames: [keyof Score, string, string][] = [
  ["class_gaps", "springuur voor een klas", "springuren voor klassen"],
  ["class_late_starts", "lesuur dat een klas later begint", "lesuren dat een klas later begint"],
  ["teacher_gaps", "springuur voor een leerkracht", "springuren voor leerkrachten"],
  ["many_gaps", "springuur boven de vier per week voor een leerkracht", "springuren boven de vier per week voor leerkrachten"],
  ["single_days", "dag met één lesuur voor een leerkracht", "dagen met één lesuur voor leerkrachten"],
  ["free_half_days_missing", "vrije halve dag die een leerkracht niet krijgt", "vrije halve dagen die leerkrachten niet krijgen"],
  ["next_days", "vak op twee dagen na elkaar", "keer een vak op twee dagen na elkaar"],
  ["period_changes", "extra lesuur waarop een vak staat", "extra lesuren waarop een vak staat"],
  ["titular_misses", "dag die niet bij de klastitularis begint", "dagen die niet bij de klastitularis beginnen"],
  ["wishes_broken", "wens van een leerkracht of klas niet gehaald", "wensen van leerkrachten of klassen niet gehaald"],
  ["spread", "vak twee keer op dezelfde dag", "keer een vak twee keer op dezelfde dag"],
  ["spread_heavy", "derde lesuur van een vak op dezelfde dag", "keer een derde lesuur van een vak op dezelfde dag"],
  ["room_misses", "lesuur niet in het eigen lokaal", "lesuren niet in het eigen lokaal"],
  ["campus_trips", "verplaatsing tussen campussen voor een leerkracht", "verplaatsingen tussen campussen voor leerkrachten"],
  ["moment_misses", "lesuur niet in het gekozen deel van de dag", "lesuren niet in het gekozen deel van de dag"],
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

/** Zoveel lessen proberen we hoogstens weg te laten om te vinden bij welke les een melding hoort. */
const CONFLICT_PROBE_LIMIT = 400;

/**
 * Bij welke les hoort elke overtreden regel? Zonder die les verdwijnt de melding. Eerst de vastgezette lessen
 * (na "Toch verplaatsen" meestal de oorzaak), dan de andere, zolang het rooster niet te groot is.
 * Geeft per melding de les terug; een melding zonder les (bv. te weinig lesuren in de week) ontbreekt.
 */
export function conflictLessons(
  school: SchoolData,
  placements: Placement[],
  conflicts: Conflict[],
  first: (p: Placement) => boolean = () => false,
  // Hoogstens zo lang zoeken (ms): bij een grote school met veel meldingen blijft het scherm vlot.
  budget = 250,
): Map<string, Placement> {
  const out = new Map<string, Placement>();
  if (conflicts.length === 0) return out;
  const ordered = [...placements.filter(first), ...placements.filter((p) => !first(p))].slice(0, CONFLICT_PROBE_LIMIT);
  const until = Date.now() + budget;
  for (const p of ordered) {
    if (out.size === conflicts.length || Date.now() > until) break;
    const left = new Set(findConflicts(school, placements.filter((q) => q !== p)).map((c) => c.message));
    for (const c of conflicts) if (!out.has(c.message) && !left.has(c.message)) out.set(c.message, p);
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
  // Het hele blok verplaatsen waar dit lesuur in zit, in plaats van alleen dit lesuur.
  whole = false,
): MoveCheck {
  const lesson = school.lessons.find((l) => l.id === source.lesson_id);
  const isClosed = (period: number) => school.grid.closed.some((s) => s.day === to.day && s.period === period);
  if (!lesson || isClosed(to.period)) {
    return { kind: "kan_niet", reasons: ["Op dat lesuur is er geen les."], move: null, delta: 0 };
  }
  // Een blok dat meeschuift, moet helemaal binnen de lesdag vallen.
  const unit = whole ? blockOf(school, placements, source) : [source];
  const periods = unit.map((p) => to.period + p.period - source.period);
  const first = Math.min(...periods);
  const last = Math.max(...periods);
  if (unit.length > 1) {
    const outside = first < 0 || last >= school.grid.periods.length;
    const shut = periods.find((period) => !outside && isClosed(period));
    if (outside || shut !== undefined) {
      const why = outside
        ? first < 0
          ? "het zou voor het 1ste lesuur beginnen"
          : "het zou na het laatste lesuur eindigen"
        : `op ${slotName(school.grid, to.day, shut!)} is er geen les`;
      return { kind: "kan_niet", reasons: [`Het blok van ${unit.length} lesuren past daar niet: ${why}.`], move: null, delta: 0 };
    }
  }
  const before = base ?? { conflicts: findConflicts(school, placements), score: scoreOf(school, placements) };
  const move = moveLesson(school, placements, source, to, whole);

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
    return { kind: "kan_niet", reasons: fresh.map((c) => c.message), move: null, delta: 0, forced: move };
  }
  const after = scoreOf(school, move.placements);
  const delta = after.penalty - before.score.penalty;
  const reasons = scoreChanges(before.score, after);
  if (move.swapped.length > 0) {
    const names = move.swapped.map((s) => lessonLabel(school, school.lessons.find((l) => l.id === s.from.lesson_id)!));
    reasons.unshift(`Wisselt van plaats met ${[...new Set(names)].join(" en ")}.`);
  }
  if (unit.length > 1) {
    const dayName = (school.grid.days[to.day] ?? `dag ${to.day + 1}`).toLowerCase();
    reasons.unshift(`Het blok staat dan op ${dayName} van het ${ordinal(first + 1)} tot en met het ${ordinal(last + 1)} uur.`);
  }
  return { kind: delta > 0 ? "minder" : "goed", reasons, move, delta };
}

/** Alle mogelijke doelplekken voor één les, per slot ("dag-uur"). */
export function checkAllMoves(
  school: SchoolData,
  placements: Placement[],
  source: Placement,
  pinned: Set<string> = new Set(),
  whole = false,
): Map<string, MoveCheck> {
  const base = { conflicts: findConflicts(school, placements), score: scoreOf(school, placements) };
  const out = new Map<string, MoveCheck>();
  school.grid.days.forEach((_, day) =>
    school.grid.periods.forEach((_, period) => {
      if (day === source.day && period === source.period) return;
      out.set(slotKey(day, period), checkMove(school, placements, source, { day, period }, pinned, base, whole));
    }),
  );
  return out;
}
