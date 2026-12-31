import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "./fixtures/solver-parity.json";
import { lunchPeriods, lunchText, toggleLunchPeriod } from "./lunch";
import { checkMove, findConflicts, gapsOfDay, scoreOf } from "./schedule-check";
import type { SchoolData } from "./school-schema";
import type { Placement, Score } from "./types";

type Case = { name: string; school: SchoolData; placements: Placement[]; score: Score };
const fixture = (cases as unknown as Case[]).find((c) => c.name === "verspringende middag")!;

test("verspringende middagpauze: de lesuren en de tekst", () => {
  const grid = { periods: ["1", "2", "3", "4", "5", "6", "7"], lunch_window: [4, 3, 9, 3] };
  assert.deepEqual(lunchPeriods(grid), [3, 4]);
  assert.deepEqual(lunchPeriods({ ...grid, lunch_window: [3] }), [], "één lesuur is geen venster");
  assert.deepEqual(lunchPeriods({ periods: grid.periods }), []);
  assert.equal(lunchText([3, 4]), "lesuur 4 en 5");
  assert.equal(lunchText([3, 4, 5]), "lesuur 4, 5 en 6");
  const g = { days: ["Ma"], periods: grid.periods, closed: [] };
  assert.deepEqual(toggleLunchPeriod(toggleLunchPeriod(g, 4), 3).lunch_window, [3, 4]);
  assert.deepEqual(toggleLunchPeriod({ ...g, lunch_window: [3, 4] }, 3).lunch_window, [4]);
});

test("verspringende middagpauze: één leeg lesuur ervan is geen springuur", () => {
  const busy = [true, true, false, false, false, true, true];
  assert.deepEqual(gapsOfDay(busy), { gaps: 3, late: 0 });
  assert.deepEqual(gapsOfDay(busy, new Set([3, 4])), { gaps: 2, late: 0 });
  // Leeg vóór de eerste les is laat beginnen, geen pauze.
  assert.deepEqual(gapsOfDay([false, false, false, false, true, true, true], new Set([3, 4])), { gaps: 0, late: 4 });
});

test("verspringende middagpauze: zelfde score als de rekendienst", () => {
  assert.deepEqual(scoreOf(fixture.school, fixture.placements), fixture.score);
  assert.deepEqual(findConflicts(fixture.school, fixture.placements), []);
});

test("verspringende middagpauze: les in alle lesuren ervan wordt gemeld en geweigerd", () => {
  const school = fixture.school;
  const ned = (day: number, period: number): Placement => ({ lesson_id: "ned-a", day, period, room_id: "k1" });
  const conflicts = findConflicts(school, [ned(0, 3), ned(0, 4)]).filter((c) => c.code === "middagpauze");
  assert.deepEqual(
    conflicts.map((c) => c.message),
    ["Klas 1A heeft op ma les in lesuur 4 en 5 en dus geen middagpauze.", "An heeft op ma les in lesuur 4 en 5 en dus geen middagpauze."],
  );
  // Zelf plannen: de tweede les naast de eerste in de pauze kan niet.
  const placements = [ned(0, 3), ned(1, 0)];
  const move = checkMove(school, placements, placements[1], { day: 0, period: 4 });
  assert.equal(move.kind, "kan_niet");
  assert.ok(move.reasons.some((r) => /geen middagpauze/.test(r)), move.reasons.join(" "));
});
