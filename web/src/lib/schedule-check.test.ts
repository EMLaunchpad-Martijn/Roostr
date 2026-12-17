import assert from "node:assert/strict";
import { test } from "node:test";
import demo from "../data/demo-school.json";
import cases from "./fixtures/solver-parity.json";
import { checkAllMoves, checkMove, findConflicts, moveLesson, ordinal, qualityReport, scoreOf } from "./schedule-check";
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
  for (const metric of ["class_gaps", "class_late_starts", "teacher_gaps", "spread", "wishes_broken"] as const) {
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
