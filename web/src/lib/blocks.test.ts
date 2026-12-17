import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "./fixtures/solver-parity.json";
import { blockLabel, blockSize, looseUnits, maxBlocks, parseBlocks } from "./blocks";
import { applyImport, guessMapping, parseTable } from "./import";
import { checkAllMoves, findConflicts, scoreOf } from "./schedule-check";
import { parseSchoolData, type SchoolData } from "./school-schema";
import type { Placement, Score } from "./types";
import { applyWorkbook, planWorkbook, schoolSheets } from "./workbook";

type Case = { name: string; school: SchoolData; placements: Placement[]; score: Score };
// Praktijk: twee blokken van vier. Technologie: vier uur waarvan één blok van drie. Nederlands: drie losse uren.
const { school, placements } = (cases as unknown as Case[]).find((c) => c.name === "blokken van drie en vier")!;
const lesson = (id: string) => school.lessons.find((l) => l.id === id)!;
const only = (id: string): SchoolData => ({ ...school, lessons: school.lessons.filter((l) => l.id === id) });
const place = (lesson_id: string, day: number, period: number, room_id = "k1"): Placement => ({ lesson_id, day, period, room_id });

test("blokken benoemen en tellen", () => {
  assert.equal(blockLabel(1, 2), "1 blokuur");
  assert.equal(blockLabel(2, 2), "2 blokuren");
  assert.equal(blockLabel(1, 3), "1 blok van 3 lesuren");
  assert.equal(blockLabel(2, 4), "2 blokken van 4 lesuren");
  assert.equal(blockSize({}), 2);
  assert.equal(maxBlocks(8, 4), 2);
  assert.equal(maxBlocks(5, 3), 1);
  // Praktijk staat twee keer in de week, technologie twee keer (het blok en het losse uur).
  assert.equal(looseUnits(lesson("prak")), 2);
  assert.equal(looseUnits(lesson("tech")), 2);
  assert.equal(looseUnits(lesson("ned")), 3);
});

test("een cel met blokken lezen: 2, 1x3, 2 × 4", () => {
  assert.deepEqual(parseBlocks(""), { count: 0, size: 2 });
  assert.deepEqual(parseBlocks("2"), { count: 2, size: 2 });
  assert.deepEqual(parseBlocks("1x3"), { count: 1, size: 3 });
  assert.deepEqual(parseBlocks(" 2 × 4 "), { count: 2, size: 4 });
  assert.deepEqual(parseBlocks("1X3"), { count: 1, size: 3 });
  assert.equal(parseBlocks("1x5"), null);
  assert.equal(parseBlocks("1x1"), null);
  assert.equal(parseBlocks("veel"), null);
});

test("een blok van drie of vier dat niet als blok staat, wordt gemeld", () => {
  assert.deepEqual(findConflicts(school, placements), []);
  const tech = only("tech");
  const blockCodes = (roster: Placement[]) => findConflicts(tech, roster).filter((c) => c.code === "blokuur");
  // Drie uur na elkaar in één lokaal, vóór of na de middag: in orde.
  assert.equal(blockCodes([place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 2), place("tech", 1, 5)]).length, 0);
  assert.equal(blockCodes([place("tech", 1, 4), place("tech", 1, 5), place("tech", 1, 6), place("tech", 1, 0)]).length, 0);
  // Over de middag (na het 4de uur), met een gat, of in twee lokalen: geen blok.
  const overLunch = blockCodes([place("tech", 1, 2), place("tech", 1, 3), place("tech", 1, 4), place("tech", 1, 7)]);
  assert.equal(overLunch.length, 1);
  assert.match(overLunch[0].message, /een blok van 3 lesuren nodig: drie lesuren na elkaar in hetzelfde lokaal, niet over de middag/);
  assert.equal(blockCodes([place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 3), place("tech", 1, 5)]).length, 1);
  assert.equal(blockCodes([place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 2, "w1"), place("tech", 1, 5)]).length, 1);
  // Twee blokken van vier: één halve dag is niet genoeg.
  const prak = only("prak");
  const half = [0, 1, 2, 3].map((p) => place("prak", 0, p, "w1"));
  const loose = [place("prak", 1, 0, "w1"), place("prak", 1, 1, "w1"), place("prak", 1, 2, "w1"), place("prak", 2, 0, "w1")];
  const missing = findConflicts(prak, [...half, ...loose]).filter((c) => c.code === "blokuur");
  assert.equal(missing.length, 1);
  assert.match(missing[0].message, /2 blokken van 4 lesuren nodig: vier lesuren/);
});

test("een blok telt als één keer op een dag", () => {
  const tech = only("tech");
  // Blok van drie en het losse uur op een andere dag: niets te veel.
  let score = scoreOf(tech, [place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 2), place("tech", 2, 0)]);
  assert.deepEqual([score.spread, score.spread_heavy], [0, 0]);
  // Het losse uur op dezelfde dag: twee keer op een dag.
  score = scoreOf(tech, [place("tech", 1, 0), place("tech", 1, 1), place("tech", 1, 2), place("tech", 1, 3)]);
  assert.deepEqual([score.spread, score.spread_heavy], [1, 0]);
  // Geen blok (over de middag): elk uur telt los.
  score = scoreOf(tech, [place("tech", 1, 2), place("tech", 1, 3), place("tech", 1, 4), place("tech", 2, 0)]);
  assert.deepEqual([score.spread, score.spread_heavy], [2, 1]);
});

test("zelf plannen: één uur uit een blok van vier halen kan niet", () => {
  const source = placements.find((p) => p.lesson_id === "prak")!;
  let refused = 0;
  for (const check of checkAllMoves(school, placements, source).values()) {
    if (check.kind !== "kan_niet") {
      assert.deepEqual(findConflicts(school, check.move!.placements), []);
      continue;
    }
    if (check.reasons.some((r) => /blokken van 4 lesuren nodig/.test(r))) refused++;
  }
  assert.ok(refused > 0);
});

const empty = (): SchoolData => ({
  grid: { days: ["Maandag", "Dinsdag", "Woensdag"], periods: ["1", "2", "3", "4", "5", "6", "7", "8"], closed: [], lunch_after: 3 },
  teachers: [],
  classes: [],
  rooms: [],
  lessons: [],
});

test("lesopdrachten inlezen met blokken van drie en vier", () => {
  const rows = parseTable(
    [
      "Vak\tLeerkracht\tKlas\tUren\tBlokuren\tLesuren per blok",
      "Praktijk\tAn\t3A\t8\t2x4\t",
      "Technologie\tBert\t3A\t4\t1\t3",
      "LO\tCas\t3A\t2\t1\t",
      "Nederlands\tCas\t3A\t3\t\t",
      "Frans\tDirk\t3A\t3\t3x3\t",
      "Engels\tDirk\t3A\t2\tveel\t",
      "Wiskunde\tDirk\t3A\t4\t1\t7",
    ].join("\n"),
  );
  const { mapping, hasHeader } = guessMapping(rows, "lesopdrachten");
  assert.equal(mapping.blokuren, 4);
  assert.equal(mapping.bloklengte, 5);
  const result = applyImport(empty(), "lesopdrachten", rows, mapping, hasHeader);
  assert.equal(result.added, 7);
  const got = result.data.lessons.map((l) => [l.subject, l.double_periods ?? 0, l.block_size ?? 2]);
  assert.deepEqual(got, [
    ["Praktijk", 2, 4],
    ["Technologie", 1, 3],
    ["LO", 1, 2],
    ["Nederlands", 0, 2],
    // Drie blokken van drie passen niet in drie uur: het worden er zoveel als er passen.
    ["Frans", 1, 3],
    ["Engels", 0, 2],
    ["Wiskunde", 1, 2],
  ]);
  assert.ok(result.warnings.some((w) => /"veel" niet begrepen/.test(w.reason)));
  assert.ok(result.warnings.some((w) => /2, 3 of 4 lesuren/.test(w.reason)));
  assert.ok(parseSchoolData(result.data).ok, "geïmporteerde gegevens zijn geldig");
});

test("de werkmap bewaart de lengte van een blok en leest ze weer in", () => {
  const sheets = schoolSheets(school);
  const text = (name: string) => sheets.find((s) => s.name === name)!.rows.map((row) => row.map((c) => (c && typeof c === "object" ? c.value : c)));
  const header = text("Lesopdrachten")[0];
  const blocks = text("Lesopdrachten")
    .slice(1)
    .map((row) => [row[0], row[header.indexOf("Blokuren")]]);
  assert.deepEqual(blocks, [
    ["Praktijk", "2x4"],
    ["Technologie", "1x3"],
    ["Nederlands", null],
  ]);
  const plan = planWorkbook(sheets.map((s) => ({ name: s.name, rows: text(s.name).map((row) => row.map((c) => (c == null ? "" : String(c)))) })));
  const again = applyWorkbook({ ...empty(), grid: school.grid }, plan).data;
  assert.deepEqual(
    again.lessons.map((l) => [l.subject, l.hours, l.double_periods ?? 0, l.block_size ?? 2]),
    school.lessons.map((l) => [l.subject, l.hours, l.double_periods ?? 0, l.block_size ?? 2]),
  );
});

test("meer blokken dan er in de uren passen, worden geweigerd", () => {
  const bad = { ...school, lessons: school.lessons.map((l) => (l.id === "tech" ? { ...l, double_periods: 2 } : l)) };
  const parsed = parseSchoolData(bad);
  assert.ok(!parsed.ok);
  assert.match(parsed.error, /daar passen geen 2 blokken van 3 lesuren in/);
  const size = { ...school, lessons: school.lessons.map((l) => (l.id === "tech" ? { ...l, block_size: 5 } : l)) };
  assert.ok(!parseSchoolData(size).ok);
});
