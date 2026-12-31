import { defaultWeights, weightsOf } from "./weights";
import { halfDays } from "./moments";
import assert from "node:assert/strict";
import { test } from "node:test";
import demo from "../data/demo-school.json";
import cases from "./fixtures/solver-parity.json";
import { bannedText, checkAllMoves, dayGroups, fullDayEnds, titularLessons, samePeriodFloor, checkMove, findConflicts, moveLesson, nextDayApplies, ordinal, preferredRoom, qualityReport, scoreOf } from "./schedule-check";
import type { SchoolData } from "./school-schema";
import type { Placement, Score } from "./types";

type Case = { name: string; school: SchoolData; placements: Placement[]; score: Score };
const fixtures = cases as unknown as Case[];
const { name: _name, ...demoSchool } = demo as unknown as SchoolData & { name: string };
void _name;
const demoRoster = fixtures[0].placements;

const at = (placements: Placement[], lessonId: string) => placements.filter((p) => p.lesson_id === lessonId);

for (const c of fixtures) {
  test(`score en regels komen overeen met de solver: ${c.name}`, () => {
    assert.deepEqual(findConflicts(c.school, c.placements), []);
    assert.deepEqual(scoreOf(c.school, c.placements), c.score);
  });
}

test("de fixtures raken elke soort strafpunt", () => {
  for (const metric of ["class_gaps", "class_late_starts", "teacher_gaps", "spread", "wishes_broken", "room_misses", "campus_trips", "spread_heavy", "moment_misses", "single_days", "next_days", "free_half_days_missing", "period_changes", "titular_misses"] as const) {
    assert.ok(fixtures.some((c) => (c.score[metric] ?? 0) > 0), metric);
  }
});

test("rangtelwoorden", () => {
  assert.deepEqual([1, 2, 3, 7, 8, 9].map(ordinal), ["1ste", "2de", "3de", "7de", "8ste", "9de"]);
});

test("een ontbrekend lesuur en een dubbel geboekte leerkracht worden gemeld", () => {
  const [first, ...rest] = demoRoster;
  const missing = findConflicts(demoSchool, rest);
  assert.equal(missing.length >= 1, true);
  assert.equal(missing.some((c) => c.code === "uren"), true);

  // Zet de eerste les op de plek van een andere les van dezelfde klas.
  const lesson = demoSchool.lessons.find((l) => l.id === first.lesson_id)!;
  const other = rest.find((p) => {
    const l = demoSchool.lessons.find((x) => x.id === p.lesson_id)!;
    return l.id !== lesson.id && l.class_ids.some((c) => lesson.class_ids.includes(c));
  })!;
  const clash = findConflicts(demoSchool, [{ ...first, day: other.day, period: other.period }, ...rest]);
  assert.equal(clash.some((c) => c.code === "klas_dubbel"), true);
});

test("een les verplaatsen naar een gesloten lesuur kan niet, met uitleg", () => {
  const source = demoRoster[0];
  const closed = demoSchool.grid.closed[0];
  const check = checkMove(demoSchool, demoRoster, source, closed);
  assert.equal(check.kind, "kan_niet");
  assert.match(check.reasons[0], /geen les/);
});

test("verplaatsen naar een bezet lesuur van dezelfde klas wisselt de twee lessen", () => {
  const source = at(demoRoster, "engels-1a")[0];
  const target = demoRoster.find((p) => p.lesson_id === "geschiedenis-1a")!;
  const move = moveLesson(demoSchool, demoRoster, source, { day: target.day, period: target.period });
  assert.equal(move.placements.length, demoRoster.length);
  assert.deepEqual(
    at(move.placements, "engels-1a").map((p) => [p.day, p.period]),
    [[target.day, target.period]],
  );
  assert.deepEqual(
    at(move.placements, "geschiedenis-1a").map((p) => [p.day, p.period]),
    [[source.day, source.period]],
  );
  assert.equal(move.swapped.length, 1);
});

test("een vastgezette les wisselt niet mee", () => {
  const source = at(demoRoster, "engels-1a")[0];
  const target = demoRoster.find((p) => p.lesson_id === "geschiedenis-1a")!;
  const pinned = new Set([`geschiedenis-1a@${target.day}-${target.period}`]);
  const check = checkMove(demoSchool, demoRoster, source, { day: target.day, period: target.period }, pinned);
  assert.equal(check.kind, "kan_niet");
  assert.match(check.reasons[0], /staat daar vast/);
});

test("lessen uit dezelfde cluster verhuizen samen", () => {
  const source = at(demoRoster, "latijn-1a-1b")[0];
  const before = at(demoRoster, "stem-1a-1b").some((p) => p.day === source.day && p.period === source.period);
  assert.equal(before, true);
  const checks = checkAllMoves(demoSchool, demoRoster, source);
  const [slot, check] = [...checks].find(([, c]) => c.kind !== "kan_niet")!;
  const [day, period] = slot.split("-").map(Number);
  assert.ok(check.move);
  assert.equal(check.move.moved.length, 2);
  for (const id of ["latijn-1a-1b", "stem-1a-1b"]) {
    assert.equal(at(check.move.placements, id).some((p) => p.day === day && p.period === period), true);
  }
  assert.deepEqual(findConflicts(demoSchool, check.move.placements), []);
});

test("elke toegelaten verplaatsing geeft een rooster zonder conflicten", () => {
  const source = at(demoRoster, "muziek-2b")[0];
  const checks = checkAllMoves(demoSchool, demoRoster, source);
  assert.equal(checks.size, demoSchool.grid.days.length * demoSchool.grid.periods.length - 1);
  let allowed = 0;
  for (const check of checks.values()) {
    if (check.kind === "kan_niet") {
      assert.ok(check.reasons.length > 0);
      continue;
    }
    allowed++;
    assert.deepEqual(findConflicts(demoSchool, check.move!.placements), []);
    assert.equal(check.delta, scoreOf(demoSchool, check.move!.placements).penalty - scoreOf(demoSchool, demoRoster).penalty);
  }
  assert.ok(allowed > 0);
});

test("een verplaatsing die een springuur geeft, kan wel maar is minder goed", () => {
  // Klas 1A heeft 32 van de 36 lesuren: zoek een vrij uur aan het einde van een dag.
  const source = at(demoRoster, "muziek-1a")[0];
  const checks = checkAllMoves(demoSchool, demoRoster, source);
  const worse = [...checks.values()].filter((c) => c.kind === "minder");
  assert.ok(worse.length > 0);
  assert.ok(worse.every((c) => c.delta > 0 && c.reasons.length > 0));
});

test("het kwaliteitsrapport telt lesuren per leerkracht, klas en lokaal", () => {
  const report = qualityReport(demoSchool, demoRoster);
  assert.equal(report.classes.find((c) => c.id === "1a")!.hours, 32);
  const taught = demoSchool.lessons.reduce((sum, l) => sum + l.hours * l.teacher_ids.length, 0);
  assert.equal(report.teachers.reduce((sum, t) => sum + t.hours, 0), taught);
  assert.equal(report.rooms.reduce((sum, r) => sum + r.used, 0), demoRoster.length);
  assert.equal(report.rooms[0].open, 36);
});

test("eigen lokalen: de leerkracht gaat voor op de klas, en alleen als het lokaal past", () => {
  const c = fixtures.find((f) => f.name === "eigen lokalen en deeltijds")!;
  const lesson = (id: string) => c.school.lessons.find((l) => l.id === id)!;
  // An heeft K2 als eigen lokaal; klas 1A heeft K1 als vast lokaal.
  assert.deepEqual(preferredRoom(c.school, lesson("wis-a")), { roomId: "k2", owner: "teacher", ownerId: "an" });
  assert.deepEqual(preferredRoom(c.school, lesson("ned-a")), { roomId: "k1", owner: "class", ownerId: "1a" });
  const tooSmall = { ...c.school, rooms: c.school.rooms.map((r) => (r.id === "k1" ? { ...r, capacity: 5 } : r)) };
  assert.equal(preferredRoom(tooSmall, lesson("ned-a")), null);

  const report = qualityReport(c.school, c.placements);
  assert.equal(report.homeRooms, true);
  assert.equal(report.score.room_misses, 6);
  assert.equal(
    report.teachers.reduce((n, t) => n + t.roomMisses, 0) + report.classes.reduce((n, k) => n + k.roomMisses, 0),
    6,
    "elke gemiste keer staat bij de leerkracht of klas van wie het lokaal is",
  );
  assert.equal(qualityReport(demoSchool, demoRoster).homeRooms, false);
});

test("een deeltijdse leerkracht die op te veel dagen staat, wordt gemeld en een verplaatsing daarheen geweigerd", () => {
  const c = fixtures.find((f) => f.name === "eigen lokalen en deeltijds")!;
  const casDays = new Set(c.placements.filter((p) => p.lesson_id.startsWith("fr-")).map((p) => p.day));
  assert.equal(casDays.size, 2, "Cas komt twee dagen");
  const other = [0, 1, 2].find((d) => !casDays.has(d))!;
  const source = c.placements.find((p) => p.lesson_id === "fr-a")!;

  // Zet één les Frans met de hand op de derde dag.
  const moved = c.placements.map((p) => (p === source ? { ...p, day: other } : p));
  const conflict = findConflicts(c.school, moved).find((x) => x.code === "leerkracht_max_dagen");
  assert.equal(conflict?.message, "Cas heeft op 3 dagen les, maar komt maximaal 2 dagen per week.");

  for (const [slot, check] of checkAllMoves(c.school, c.placements, source)) {
    if (Number(slot.split("-")[0]) !== other) continue;
    assert.equal(check.kind, "kan_niet", `Frans naar ${slot}`);
  }
});

test("een verplaatste les gaat naar haar eigen lokaal als dat daar vrij is", () => {
  const school: SchoolData = {
    grid: { days: ["Ma"], periods: ["1", "2", "3"], closed: [] },
    teachers: [
      { id: "an", name: "An", unavailable: [], wishes: [] },
      { id: "bert", name: "Bert", unavailable: [], wishes: [] },
    ],
    classes: [
      { id: "1a", name: "1A", size: 20, home_room_id: "k1" },
      { id: "1b", name: "1B", size: 20 },
    ],
    rooms: [
      { id: "k1", name: "K1", type: "klas", capacity: 25 },
      { id: "k2", name: "K2", type: "klas", capacity: 25 },
    ],
    lessons: [
      { id: "wis", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" },
      { id: "ned", subject: "Nederlands", teacher_ids: ["bert"], class_ids: ["1b"], hours: 1, room_type: "klas" },
    ],
  };
  // Het 1ste uur zit 1B in K1, dus 1A wijkt uit naar K2. Het 2de uur is K1 vrij.
  const roster: Placement[] = [
    { lesson_id: "ned", day: 0, period: 0, room_id: "k1" },
    { lesson_id: "wis", day: 0, period: 0, room_id: "k2" },
  ];
  assert.equal(scoreOf(school, roster).room_misses, 1);
  const check = checkMove(school, roster, roster[1], { day: 0, period: 1 });
  assert.equal(check.move?.moved[0].room_id, "k1");
  assert.ok(check.reasons.includes("1 lesuur niet in het eigen lokaal minder"), check.reasons.join(" | "));
});

// ── A- en B-weken ───────────────────────────────────────────────────────────

const abCase = fixtures.find((c) => c.name === "A- en B-weken")!;

test("A- en B-weken: de solver zet een A-les en een B-les van dezelfde klas op één lesuur", () => {
  const { school, placements } = abCase;
  const weekOf = new Map(school.lessons.map((l) => [l.id, l.week ?? null]));
  const shared = placements.filter((p) =>
    placements.some((q) => q !== p && q.day === p.day && q.period === p.period && weekOf.get(p.lesson_id) === "A" && weekOf.get(q.lesson_id) === "B"),
  );
  assert.ok(shared.length > 0, "geen gedeeld lesuur in de fixture");
  assert.equal(qualityReport(school, placements).weeks, true);
});

const abSchool = (): SchoolData => ({
  grid: { days: ["Maandag"], periods: ["8.25", "9.15", "10.20"], closed: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [], max_periods_per_day: 2 },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 20 },
    { id: "1b", name: "1B", size: 20 },
  ],
  rooms: [
    { id: "k1", name: "K1", type: "klas", capacity: 25 },
    { id: "k2", name: "K2", type: "klas", capacity: 25 },
  ],
  lessons: [
    { id: "wis", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" },
    { id: "aard", subject: "Aardrijkskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas", week: "A" },
    { id: "gesch", subject: "Geschiedenis", teacher_ids: ["bert"], class_ids: ["1a"], hours: 1, room_type: "klas", week: "B" },
  ],
});
const on = (lessonId: string, period: number, roomId = "k1"): Placement => ({ lesson_id: lessonId, day: 0, period, room_id: roomId });

test("A- en B-weken: een A-les en een B-les botsen niet, twee lessen in dezelfde week wel", () => {
  const school = abSchool();
  // Zelfde klas, zelfde lokaal, zelfde lesuur: mag, want andere week.
  assert.deepEqual(findConflicts(school, [on("wis", 0), on("aard", 1), on("gesch", 1)]), []);

  // De A-les op het lesuur van een les van elke week: botst alleen in week A.
  const clash = findConflicts(school, [on("wis", 0), on("aard", 0, "k2"), on("gesch", 1)]);
  assert.deepEqual(clash.map((c) => c.code).sort(), ["klas_dubbel", "leerkracht_dubbel"]);
  assert.ok(clash.every((c) => c.message.endsWith("Dat is in week A.")), clash[0].message);
  assert.ok(clash.every((c) => !c.message.includes("Geschiedenis")));

  // Twee lessen van elke week die botsen: één melding, zonder week erbij.
  school.lessons[1].week = null;
  school.lessons[2].week = null;
  const both = findConflicts(school, [on("wis", 0), on("aard", 1), on("gesch", 1, "k2")]);
  assert.deepEqual(both.map((c) => c.code), ["klas_dubbel"]);
  assert.ok(!both[0].message.includes("week"));
});

test("A- en B-weken: maxima per dag tellen per week", () => {
  const school = abSchool();
  school.lessons.push({ id: "wis-b", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1b"], hours: 1, room_type: "klas" });
  // An heeft drie lessen, maar in week B maar twee: alleen week A is te veel.
  const conflicts = findConflicts(school, [on("wis", 0), on("aard", 1), on("gesch", 1), on("wis-b", 2)]);
  assert.deepEqual(conflicts.map((c) => c.code), ["leerkracht_max_per_dag"]);
  assert.match(conflicts[0].message, /An heeft op maandag 3 lesuren, maar maximaal 2 per dag\. Dat is in week A\.$/);
});

test("A- en B-weken: de score telt over de twee weken samen", () => {
  const school = abSchool();
  school.teachers[0].max_periods_per_day = null;
  // Week A: wis, aard, (leeg). Week B: wis, (leeg), gesch -> één springuur voor de klas, in week B.
  const score = scoreOf(school, [on("wis", 0), on("aard", 1), on("gesch", 2)]);
  assert.equal(score.class_gaps, 1);
  assert.equal(score.class_late_starts, 0);
  // Samen op het 2de uur: geen springuren; alleen de dagen met één lesuur voor een leerkracht tellen.
  const together = scoreOf(school, [on("wis", 0), on("aard", 1), on("gesch", 1)]);
  assert.equal(together.class_gaps + together.teacher_gaps, 0);
  assert.equal(together.penalty, defaultWeights.teacher_single_day * (together.single_days ?? 0));
  // De klas heeft in elke week 2 lesuren, ook al staan er 3 lessen in het rooster.
  const report = qualityReport(school, [on("wis", 0), on("aard", 1), on("gesch", 1)]);
  assert.equal(report.classes[0].hours, 2);
  assert.equal(report.rooms[0].used, 2);
});

test("A- en B-weken: een les naar het lesuur van de andere week verplaatsen wisselt niet", () => {
  const school = abSchool();
  const roster = [on("wis", 0), on("aard", 1), on("gesch", 2)];
  // Geschiedenis (week B) naar het lesuur van Aardrijkskunde (week A): ze delen het lesuur en het lokaal.
  const move = moveLesson(school, roster, roster[2], { day: 0, period: 1 });
  assert.deepEqual(move.swapped, []);
  assert.deepEqual(move.moved, [on("gesch", 1)]);
  assert.deepEqual(findConflicts(school, move.placements), []);
  const check = checkMove(school, roster, roster[2], { day: 0, period: 1 });
  assert.equal(check.kind, "goed");
  assert.ok(check.delta < 0);

  // Naar het lesuur van Wiskunde (elke week, zelfde klas): die twee wisselen wel.
  const swap = moveLesson(school, roster, roster[2], { day: 0, period: 0 });
  assert.deepEqual(swap.swapped.map((s) => s.to), [on("wis", 2)]);

  // Een les van elke week krijgt een ander lokaal als haar lokaal in één van de weken bezet is.
  school.lessons.push({ id: "wis-b", subject: "Wiskunde", teacher_ids: ["bert"], class_ids: ["1b"], hours: 1, room_type: "klas" });
  const withB = [on("wis", 0), on("aard", 1), on("wis-b", 2)];
  const toShared = moveLesson(school, withB, withB[2], { day: 0, period: 1 });
  assert.deepEqual(toShared.moved, [on("wis-b", 1, "k2")]);
});

test("A- en B-weken: een cluster met lessen in verschillende weken wordt gemeld", () => {
  const school = abSchool();
  school.lessons[1].cluster = "keuze";
  school.lessons[2].cluster = "keuze";
  const conflicts = findConflicts(school, [on("wis", 0), on("aard", 1), on("gesch", 1, "k2")]);
  assert.ok(conflicts.some((c) => c.code === "cluster_week"));
});

test("een derde lesuur van hetzelfde vak op één dag telt extra, een blokuur telt als één keer", () => {
  const { school } = fixtures.find((c) => c.name === "drie keer op een dag")!;
  const place = (lesson_id: string, day: number, period: number, room_id = "k1"): Placement => ({ lesson_id, day, period, room_id });
  const only = (id: string, hours: number, blocks = 0): SchoolData => ({
    ...school,
    lessons: school.lessons.filter((l) => l.id === id).map((l) => ({ ...l, hours, double_periods: blocks })),
  });
  // Vier uur wiskunde in twee dagen: 3 + 1 geeft één derde lesuur, 4 + 0 geeft er twee, 2 + 2 geen.
  const wis = only("wis", 4);
  assert.equal(scoreOf(wis, [place("wis", 0, 0), place("wis", 0, 1), place("wis", 0, 3), place("wis", 1, 0)]).spread_heavy, 1);
  assert.equal(scoreOf(wis, [0, 1, 2, 3].map((p) => place("wis", 0, p))).spread_heavy, 2);
  assert.equal(scoreOf(wis, [place("wis", 0, 0), place("wis", 0, 1), place("wis", 1, 0), place("wis", 1, 1)]).spread_heavy, 0);
  // Meer dan vier losse uren in twee dagen: drie op een dag moet, dus geen strafpunt.
  assert.equal(scoreOf(only("wis", 5), [0, 1, 2].map((p) => place("wis", 0, p)).concat([place("wis", 1, 0), place("wis", 1, 1)])).spread_heavy, 0);
  // Techniek met één blokuur: blokuur + los uur op één dag telt als twee keer.
  const tech = only("tech", 3, 1);
  const blocked = scoreOf(tech, [place("tech", 1, 0, "tech"), place("tech", 1, 1, "tech"), place("tech", 1, 3, "tech")]);
  assert.deepEqual([blocked.spread, blocked.spread_heavy], [1, 0]);
  // Staan de drie uren los (of over de middag), dan is er geen blokuur dat het derde uur wegwerkt.
  const loose = scoreOf(tech, [place("tech", 1, 0, "tech"), place("tech", 1, 2, "tech"), place("tech", 1, 4, "tech")]);
  assert.deepEqual([loose.spread, loose.spread_heavy], [2, 1]);
  // Een derde uur kost zes strafpunten: drie en één tegenover twee en twee, telkens zonder springuren.
  // Bij drie en één komt de leerkracht op de tweede dag voor één lesuur: daar komen er vier bij.
  const threeOne = scoreOf(wis, [place("wis", 0, 0), place("wis", 0, 1), place("wis", 0, 2), place("wis", 1, 0)]);
  const twoTwo = scoreOf(wis, [place("wis", 0, 0), place("wis", 0, 1), place("wis", 1, 0), place("wis", 1, 1)]);
  assert.equal(threeOne.single_days, 1);
  assert.equal(threeOne.penalty - twoTwo.penalty, 6 + 4);

  // Een dag met één lesuur voor een leerkracht telt, een dag zonder les niet.
  const report = qualityReport(wis, [place("wis", 0, 0), place("wis", 0, 1), place("wis", 0, 2), place("wis", 1, 0)]);
  assert.equal(report.teachers.find((t) => t.hours > 0)?.singleDays, 1);
});

test("een vak van twee of drie lesuren op twee dagen na elkaar telt, vrijdag en maandag niet", () => {
  const school = structuredClone(demoSchool);
  const five = { grid: { ...school.grid, days: ["ma", "di", "wo", "do", "vr"] } };
  assert.equal(nextDayApplies(five, { hours: 2 }), true);
  assert.equal(nextDayApplies(five, { hours: 3 }), true);
  assert.equal(nextDayApplies(five, { hours: 4 }), false);
  assert.equal(nextDayApplies(five, { hours: 1 }), false);
  // Een blokuur telt als één keer: 3 lesuren met één blokuur zijn twee keer per week.
  assert.equal(nextDayApplies(five, { hours: 3, double_periods: 1, block_size: 2 }), true);
  assert.equal(nextDayApplies({ grid: { ...school.grid, days: ["ma", "di"] } }, { hours: 2 }), false);

  const lesson = school.lessons.find((l) => l.hours === 2 && !l.double_periods)!;
  const only: SchoolData = { ...school, grid: { ...school.grid, ...five.grid, closed: [] }, lessons: [lesson] };
  const place = (day: number): Placement => ({ lesson_id: lesson.id, day, period: 0, room_id: school.rooms[0].id });
  assert.equal(scoreOf(only, [place(0), place(1)]).next_days, 1);
  assert.equal(scoreOf(only, [place(0), place(2)]).next_days, 0);
  assert.equal(scoreOf(only, [place(4), place(0)]).next_days, 0);
  const report = qualityReport(only, [place(2), place(3)]);
  assert.equal(report.classes.find((c) => lesson.class_ids.includes(c.id))?.nextDays, 1);
});

test("vrije halve dagen: woensdagnamiddag telt niet, wat ontbreekt kost strafpunten", () => {
  const school = structuredClone(demoSchool);
  const grid = { ...school.grid, days: ["ma", "wo"], periods: ["1", "2", "3", "4"], lunch_after: 1, closed: [{ day: 1, period: 2 }, { day: 1, period: 3 }] };
  assert.deepEqual(halfDays(grid), [[[0, 0], [0, 1]], [[0, 2], [0, 3]], [[1, 0], [1, 1]]]);
  const lesson = { ...school.lessons[0], hours: 3, double_periods: 0, block_size: undefined, teacher_ids: [school.teachers[0].id] };
  const teacher = { ...school.teachers[0], free_half_days: 2, unavailable: [], wishes: [] };
  const only: SchoolData = { ...school, grid, lessons: [lesson], teachers: [teacher] };
  const place = (day: number, period: number): Placement => ({ lesson_id: lesson.id, day, period, room_id: school.rooms[0].id });
  // Op elke halve dag les: twee te weinig.
  const all = qualityReport(only, [place(0, 0), place(0, 2), place(1, 0)]);
  assert.equal(all.score.free_half_days_missing, 2);
  assert.equal(all.teachers[0].halfDaysWanted, 2);
  assert.equal(all.freeHalfDays, true);
  // Maandagnamiddag vrij: één te weinig.
  const one = scoreOf(only, [place(0, 0), place(0, 1), place(1, 0)]);
  assert.equal(one.free_half_days_missing, 1);
  assert.equal(all.score.penalty - one.penalty >= weightsOf(only).teacher_free_half_day, true);
  // Meer vragen dan er halve dagen zijn: hoogstens zoveel als er zijn.
  const greedy: SchoolData = { ...only, teachers: [{ ...teacher, free_half_days: 9 }] };
  assert.equal(scoreOf(greedy, [place(0, 0), place(0, 1), place(1, 0)]).free_half_days_missing, 2);
});

test("een klas die liever geen les heeft op een lesuur: telt als wens, net als bij een leerkracht", () => {
  const school = structuredClone(demoSchool);
  const lesson = { ...school.lessons[0], hours: 1, double_periods: 0, block_size: undefined };
  const klas = { ...school.classes.find((c) => c.id === lesson.class_ids[0])!, wishes: [{ slot: { day: 0, period: 7 }, weight: 4 }] };
  const only: SchoolData = { ...school, lessons: [lesson], classes: [klas] };
  const place = (day: number, period: number): Placement => ({ lesson_id: lesson.id, day, period, room_id: school.rooms[0].id });
  const bad = qualityReport(only, [place(0, 7)]);
  assert.equal(bad.score.wishes_broken, 1);
  assert.deepEqual([bad.classes[0].wishes, bad.classes[0].wishesBroken, bad.classes[0].wishPenalty], [1, 1, 4]);
  assert.equal(bad.classWishes, true);
  const good = qualityReport(only, [place(0, 2)]);
  assert.equal(good.score.wishes_broken, 0);
  assert.equal(bad.score.penalty - good.score.penalty >= 4 * weightsOf(only).wish, true);
});

test("een lokaal dat elke week op een lesuur dicht is: een les die er staat botst, een verplaatste les krijgt een ander lokaal", () => {
  const source = demoRoster.find((p) => demoSchool.lessons.find((l) => l.id === p.lesson_id)?.room_type === "klas")!;
  const school = structuredClone(demoSchool);
  const room = school.rooms.find((r) => r.id === source.room_id)!;
  room.unavailable = [{ day: source.day, period: source.period }];
  assert.ok(findConflicts(school, demoRoster).some((c) => c.code === "lokaal_dicht" && c.message.includes(room.name)));

  // Een les die naar dat lesuur gaat, komt niet in het dichte lokaal.
  const other = demoRoster.find((p) => p.room_id === source.room_id && (p.day !== source.day || p.period !== source.period))!;
  const elsewhere = structuredClone(demoSchool);
  elsewhere.rooms.find((r) => r.id === source.room_id)!.unavailable = [{ day: other.day, period: other.period }];
  const move = moveLesson(elsewhere, demoRoster, source, { day: other.day, period: other.period });
  assert.ok(move.moved.length > 0);
  for (const p of move.moved) {
    assert.notEqual(p.room_id, source.room_id, "de verplaatste les komt niet in het dichte lokaal");
  }
});

test("een les die nooit op een lesuur mag: daar staan geeft een botsing, verplaatsen daarheen kan niet", () => {
  const source = demoRoster[0];
  const school = structuredClone(demoSchool);
  const lesson = school.lessons.find((l) => l.id === source.lesson_id)!;
  lesson.not_periods = [source.period];
  assert.ok(findConflicts(school, demoRoster).some((c) => c.code === "niet_op" && c.message.includes(`lesuur ${source.period + 1}`)));
  lesson.not_periods = [7];
  const target = { day: source.day === 0 ? 1 : 0, period: 7 };
  if (!school.grid.closed.some((c) => c.day === target.day && c.period === target.period)) {
    const check = checkMove(school, demoRoster, source, target);
    assert.equal(check.kind, "kan_niet");
    assert.ok(check.reasons.some((r) => /mag niet op lesuur 8/.test(r)), check.reasons.join(" | "));
  }
});

test("een les die nooit op een dag mag: daar staan geeft een botsing, verplaatsen naar die dag kan niet", () => {
  const source = demoRoster[0];
  const school = structuredClone(demoSchool);
  const lesson = school.lessons.find((l) => l.id === source.lesson_id)!;
  lesson.not_days = [source.day];
  const day = school.grid.days[source.day].toLowerCase();
  assert.ok(findConflicts(school, demoRoster).some((c) => c.code === "niet_op" && c.message.endsWith(`mag niet op ${day}.`)));
  assert.equal(bannedText(school.grid, { not_days: [2, 0], not_periods: [4] }), `${school.grid.days[0].toLowerCase()} en ${school.grid.days[2].toLowerCase()} en niet op lesuur 5`);
  const other = source.day === 0 ? 1 : 0;
  lesson.not_days = [other];
  const target = { day: other, period: source.period };
  if (!school.grid.closed.some((c) => c.day === target.day && c.period === target.period)) {
    const check = checkMove(school, demoRoster, source, target);
    assert.equal(check.kind, "kan_niet");
    assert.ok(check.reasons.some((r) => r.includes(`mag niet op ${school.grid.days[other].toLowerCase()}`)), check.reasons.join(" | "));
  }
});

test("lessen op een aparte dag: samen op één dag geeft een botsing, op andere dagen niet", () => {
  const school = structuredClone(demoSchool);
  const lessonOf = (id: string) => school.lessons.find((l) => l.id === id)!;
  // Twee verschillende lessen van dezelfde klas op dezelfde dag, en een derde op een andere dag.
  const first = demoRoster[0];
  const cls = lessonOf(first.lesson_id).class_ids[0];
  const ofClass = demoRoster.filter((p) => lessonOf(p.lesson_id).class_ids.includes(cls) && p.lesson_id !== first.lesson_id && !lessonOf(p.lesson_id).cluster);
  const sameDay = ofClass.find((p) => p.day === first.day)!;
  const daysOf = (id: string) => new Set(demoRoster.filter((p) => p.lesson_id === id).map((p) => p.day));
  lessonOf(first.lesson_id).day_group = "Sport";
  lessonOf(sameDay.lesson_id).day_group = "sport ";
  const name = school.classes.find((c) => c.id === cls)!.name;
  const day = school.grid.days[first.day].toLowerCase();
  assert.ok(
    findConflicts(school, demoRoster).some((c) => c.code === "aparte_dag" && c.message.includes(`van ${name} staan allebei op ${day}`) && c.message.endsWith('("sport").')),
    findConflicts(school, demoRoster).map((c) => c.message).join(" | "),
  );
  lessonOf(sameDay.lesson_id).day_group = null;
  const apart = ofClass.find((p) => [...daysOf(p.lesson_id)].every((d) => !daysOf(first.lesson_id).has(d)));
  if (apart) {
    lessonOf(apart.lesson_id).day_group = "sport";
    assert.equal(findConflicts(school, demoRoster).filter((c) => c.code === "aparte_dag").length, 0);
  }
  assert.equal(dayGroups(school, cls).size, apart ? 1 : 0);
});

test("een vak elke dag op hetzelfde lesuur telt alleen als de school het wil", () => {
  assert.equal(samePeriodFloor({ hours: 1, double_periods: 0 }), null);
  assert.equal(samePeriodFloor({ hours: 4, double_periods: 0 }), 1);
  assert.equal(samePeriodFloor({ hours: 4, double_periods: 1, block_size: 3 }), 3);
  const plain = qualityReport(demoSchool, demoRoster);
  assert.equal(plain.samePeriod, false);
  assert.equal(plain.score.period_changes, 0);
  const school = { ...structuredClone(demoSchool), weights: { lesson_same_period: 3 } };
  const report = qualityReport(school, demoRoster);
  assert.equal(report.samePeriod, true);
  // Met de hand nagerekend: per les het aantal verschillende lesuren min het minimum.
  let expected = 0;
  for (const lesson of school.lessons) {
    const floor = samePeriodFloor(lesson);
    const periods = new Set(demoRoster.filter((p) => p.lesson_id === lesson.id).map((p) => p.period));
    if (floor !== null && periods.size > 0) expected += Math.max(0, periods.size - floor);
  }
  assert.ok(expected > 0);
  assert.equal(report.score.period_changes, expected);
  assert.equal(report.score.penalty, plain.score.penalty + 3 * expected);
  assert.ok(report.classes.some((c) => c.periodChanges > 0));
});

test("de dag begint liefst bij de klastitularis, alleen als de school het wil", () => {
  const school = structuredClone(demoSchool);
  const cls = school.classes[0];
  const teacherId = school.lessons.find((l) => l.class_ids.includes(cls.id) && l.teacher_ids.length === 1)!.teacher_ids[0];
  cls.titular_id = teacherId;
  assert.ok(titularLessons(school, cls, null).length > 0);
  assert.deepEqual(titularLessons(school, { ...cls, titular_id: "bestaat-niet" }, null), []);
  const plain = qualityReport(school, demoRoster);
  assert.equal(plain.titular, false);
  assert.equal(plain.score.titular_misses, 0);
  const weighted = { ...school, weights: { titular_first: 5 } };
  const report = qualityReport(weighted, demoRoster);
  assert.equal(report.titular, true);
  // Met de hand nagerekend: lesdagen waarop het eerste lesuur van de klas geen les van de titularis is.
  const own = new Set(titularLessons(school, cls, null).map((l) => l.id));
  const ofClass = demoRoster.filter((p) => school.lessons.find((l) => l.id === p.lesson_id)!.class_ids.includes(cls.id));
  let expected = 0;
  for (let d = 0; d < school.grid.days.length; d++) {
    const today = ofClass.filter((p) => p.day === d);
    if (!today.length) continue;
    const first = Math.min(...today.map((p) => p.period));
    if (!today.some((p) => p.period === first && own.has(p.lesson_id))) expected++;
  }
  assert.ok(expected > 0 && expected < 5, String(expected));
  assert.equal(report.classes[0].titularMisses, expected);
  assert.equal(report.score.titular_misses, expected);
  assert.equal(report.score.penalty, plain.score.penalty + 5 * expected);
});

test("busvervoer: elke dag les op het eerste en het laatste lesuur waarop de klas op school is", () => {
  const school = structuredClone(demoSchool);
  const cls = school.classes[0];
  assert.deepEqual(fullDayEnds(school.grid, cls), []);
  cls.full_days = true;
  cls.unavailable = [{ day: 0, period: 0 }];
  const ends = fullDayEnds(school.grid, cls);
  const last = school.grid.periods.length - 1;
  // Maandag begint de klas pas het 2de lesuur; woensdagnamiddag is dicht.
  assert.deepEqual(ends.filter((s) => s.day === 0), [{ day: 0, period: 1 }, { day: 0, period: last }]);
  const wednesday = ends.filter((s) => s.day === 2);
  const closedWed = school.grid.closed.filter((s) => s.day === 2).map((s) => s.period);
  assert.equal(wednesday[1].period, Math.max(...school.grid.periods.map((_, p) => p).filter((p) => !closedWed.includes(p))));
  // Het voorbeeldrooster laat 1A op sommige dagen later beginnen of vroeger stoppen: dat botst nu.
  const ofClass = (d: number) => demoRoster.filter((p) => p.day === d && school.lessons.find((l) => l.id === p.lesson_id)!.class_ids.includes(cls.id));
  const expected = school.grid.days.filter((_, d) => ends.some((s) => s.day === d && !ofClass(d).some((p) => p.period === s.period))).length;
  const withAway = findConflicts(school, demoRoster).filter((c) => c.code === "hele_dag");
  assert.ok(expected > 0);
  assert.equal(withAway.length, expected, "één melding per dag die niet klopt");
  assert.match(withAway[0].message, /^Klas 1A komt met de bus en blijft de hele dag, maar heeft op \w+ geen les het \d+(ste|de) (en het \d+(ste|de) )?lesuur\.$/);
});
