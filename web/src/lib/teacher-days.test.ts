import assert from "node:assert/strict";
import { test } from "node:test";
import { applyImport, guessMapping, parseTable } from "./import";
import { checkMove, findConflicts } from "./schedule-check";
import { parseSchoolData, type SchoolData } from "./school-schema";
import type { Placement } from "./types";
import { applyWorkbook, planWorkbook, schoolSheets } from "./workbook";

const school: SchoolData = {
  grid: { days: ["Maandag", "Dinsdag"], periods: ["8.25", "9.15", "10.20", "11.10", "12.55"], closed: [] },
  teachers: [{ id: "an", name: "An", unavailable: [], wishes: [], min_periods_per_day: 3 }],
  classes: [{ id: "1a", name: "1A", size: 20 }],
  rooms: [{ id: "k1", name: "K1", type: "klas", capacity: 25 }],
  lessons: [{ id: "fr", subject: "Frans", teacher_ids: ["an"], class_ids: ["1a"], hours: 4, room_type: "klas" }],
};
const at = (day: number, period: number): Placement => ({ lesson_id: "fr", day, period, room_id: "k1" });

test("minstens zoveel lesuren op een lesdag: een dag met te weinig wordt gemeld", () => {
  assert.deepEqual(findConflicts(school, [at(0, 0), at(0, 1), at(0, 2), at(0, 3)]), []);
  const split = findConflicts(school, [at(0, 0), at(0, 1), at(0, 2), at(1, 0)]);
  assert.deepEqual(
    split.map((c) => [c.code, c.message]),
    [["leerkracht_min_per_dag", "An heeft op dinsdag maar 1 lesuur; op een lesdag moeten er minstens 3 staan."]],
  );
  // Zelf plannen: één les naar dinsdag halen kan niet.
  const placements = [at(0, 0), at(0, 1), at(0, 2), at(0, 3)];
  const move = checkMove(school, placements, placements[3], { day: 1, period: 0 });
  assert.equal(move.kind, "kan_niet");
  assert.ok(move.reasons.some((r) => /minstens 3/.test(r)), move.reasons.join(" "));
});

test("minstens zoveel lesuren op een lesdag: plakken en de werkmap", () => {
  const rows = parseTable("Naam\tMin per dag\nAn\t3\nBert\t\n");
  const { mapping, hasHeader } = guessMapping(rows, "leerkrachten");
  const empty: SchoolData = { ...school, teachers: [], lessons: [] };
  const result = applyImport(empty, "leerkrachten", rows, mapping, hasHeader);
  assert.deepEqual(
    result.data.teachers.map((t) => [t.name, t.min_periods_per_day ?? null]),
    [
      ["An", 3],
      ["Bert", null],
    ],
  );
  assert.ok(parseSchoolData(result.data).ok);

  const sheets = schoolSheets(school);
  const text = (name: string) => sheets.find((s) => s.name === name)!.rows.map((row) => row.map((c) => (c && typeof c === "object" ? c.value : c)));
  const plan = planWorkbook(sheets.map((s) => ({ name: s.name, rows: text(s.name).map((row) => row.map((c) => (c == null ? "" : String(c)))) })));
  const again = applyWorkbook({ ...empty, grid: school.grid }, plan).data;
  assert.equal(again.teachers[0].min_periods_per_day, 3);
});
