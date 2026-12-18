import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "./fixtures/solver-parity.json";
import { inMoment, isMorning, momentLabel, momentOf, momentText, parseMoment } from "./moments";
import { checkMove, findConflicts, qualityReport } from "./schedule-check";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

const grid = { periods: ["1", "2", "3", "4"], lunch_after: 1 };

test("de voormiddag loopt tot de middagpauze, anders de eerste helft", () => {
  assert.deepEqual([0, 1, 2, 3].map((p) => isMorning(grid, p)), [true, true, false, false]);
  assert.deepEqual([0, 1, 2, 3, 4].map((p) => isMorning({ periods: ["1", "2", "3", "4", "5"] }, p)), [true, true, true, false, false]);
});

test("moment van een les", () => {
  assert.deepEqual(momentOf({ moment: "enkel_namiddag" }), { part: "namiddag", strict: true });
  assert.deepEqual(momentOf({}), { part: null, strict: false });
  assert.equal(inMoment(grid, { moment: "voormiddag" }, 2), false);
  assert.equal(inMoment(grid, { moment: null }, 2), true);
  assert.equal(momentLabel({ moment: "enkel_voormiddag" }), "alleen in de voormiddag");
  assert.equal(momentText("namiddag"), "Liefst namiddag");
});

test("Excel: wat iemand typt wordt herkend", () => {
  assert.equal(parseMoment("voormiddag"), "voormiddag");
  assert.equal(parseMoment("Liefst namiddag"), "namiddag");
  assert.equal(parseMoment("NM"), "namiddag");
  assert.equal(parseMoment("alleen voormiddag"), "enkel_voormiddag");
  assert.equal(parseMoment("Enkel namiddag"), "enkel_namiddag");
  assert.equal(parseMoment("vm!"), "enkel_voormiddag");
  assert.equal(parseMoment(""), null);
  assert.equal(parseMoment("om het even"), null);
  assert.equal(parseMoment("voormiddag of namiddag"), null);
});

const fixture = (cases as unknown as { name: string; school: SchoolData; placements: Placement[] }[]).find((c) => c.name === "voormiddag en namiddag")!;

test("een les die alleen in de namiddag mag, kan niet naar de voormiddag", () => {
  const lo = fixture.placements.find((p) => p.lesson_id === "lo")!;
  const check = checkMove(fixture.school, fixture.placements, lo, { day: lo.day, period: 0 });
  assert.equal(check.kind, "kan_niet");
  assert.match(check.reasons[0], /mag alleen in de namiddag staan/);
  const moved = fixture.placements.map((p) => (p === lo ? { ...p, period: 0 } : p));
  assert.ok(findConflicts(fixture.school, moved).some((c) => c.code === "moment"));
});

test("kwaliteit telt lesuren buiten de voorkeur per klas", () => {
  const report = qualityReport(fixture.school, fixture.placements);
  assert.equal(report.moments, true);
  assert.equal(report.score.moment_misses, 1);
  assert.equal(report.classes[0].momentMisses, 1);
  const none = { ...fixture.school, lessons: fixture.school.lessons.map((l) => ({ ...l, moment: null })) };
  assert.equal(qualityReport(none, fixture.placements).moments, false);
});
