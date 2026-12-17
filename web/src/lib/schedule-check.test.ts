import assert from "node:assert/strict";
import { test } from "node:test";
import demo from "../data/demo-school.json";
import cases from "./fixtures/solver-parity.json";
import { checkAllMoves, checkMove, findConflicts, moveLesson, ordinal, preferredRoom, qualityReport, scoreOf } from "./schedule-check";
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
  for (const metric of ["class_gaps", "class_late_starts", "teacher_gaps", "spread", "wishes_broken", "room_misses"] as const) {
    assert.ok(fixtures.some((c) => c.score[metric] > 0), metric);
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
