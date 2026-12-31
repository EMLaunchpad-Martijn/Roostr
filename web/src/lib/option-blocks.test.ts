import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTable } from "./import";
import { applyBlocks, buildBlocks, groupLabel, parseChoices } from "./option-blocks";
import type { SchoolData } from "./school-schema";

const data = {
  grid: { days: ["ma"], periods: ["8.30"], closed: [], breaks_after: [], lunch_after: null, holidays: [] },
  teachers: [],
  classes: [
    { id: "3a", name: "3A", size: 20 },
    { id: "3b", name: "3B", size: 20 },
  ],
  rooms: [],
  lessons: [{ id: "x", subject: "Grieks", teacher_ids: [], class_ids: ["3a"], hours: 2, room_type: "klas", cluster: "Keuzeblok 1" }],
} as unknown as SchoolData;

const pasted = [
  "Leerling\tKlas\tKeuze 1\tKeuze 2",
  "A.A.\t3A\tLatijn\tEconomie",
  "B.B.\t3A\tlatijn\tMuziek",
  "C.C.\t3B\tEconomie\tMuziek",
  "D.D.\t3B\tSTEM, Muziek",
  "E.E.\t4C\tLatijn",
  "F.F.\t3B\t",
].join("\n");

test("keuzes lezen: kopregel weg, vakken in kolommen of in één cel, onbekende klassen gemeld", () => {
  const parsed = parseChoices(data, parseTable(pasted));
  assert.equal(parsed.students.length, 4);
  assert.deepEqual(parsed.students[3], { code: "D.D.", classId: "3b", choices: ["STEM", "Muziek"] });
  assert.deepEqual(parsed.unknownClasses, ["4C"]);
  assert.equal(parsed.skipped, 2);
});

test("blokken: geen leerling met twee keuzes in hetzelfde blok, zo weinig mogelijk blokken", () => {
  const { students } = parseChoices(data, parseTable(pasted));
  const result = buildBlocks(data, students, 25);
  // Latijn-Economie, Latijn-Muziek, Economie-Muziek botsen allemaal: drie blokken; STEM past bij Latijn of Economie.
  assert.equal(result.blocks.length, 3);
  for (const block of result.blocks) {
    const seen = new Set<string>();
    for (const g of block) for (const s of g.students) {
      assert.ok(!seen.has(s), `${s} staat twee keer in een blok`);
      seen.add(s);
    }
  }
  const latijn = result.blocks.flat().find((g) => g.subject === "Latijn")!;
  assert.deepEqual(latijn.students, ["A.A.", "B.B."]);
  assert.deepEqual(latijn.classIds, ["3a"]);
  assert.equal(result.idle.reduce((a, b) => a + b, 0), 4 * 3 - 8, "elke leerling heeft twee keuzes in drie blokken");
});

test("te grote groepen worden gelijk gesplitst, per klas bij elkaar", () => {
  const students = Array.from({ length: 7 }, (_, i) => ({ code: `L${i}`, classId: i < 4 ? "3b" : "3a", choices: ["Latijn"] }));
  const result = buildBlocks(data, students, 3);
  assert.equal(result.blocks.length, 1);
  assert.deepEqual(result.blocks[0].map((g) => [groupLabel(g), g.students.length, g.classIds]), [
    ["Latijn (groep 1)", 2, ["3a"]],
    ["Latijn (groep 2)", 2, ["3a", "3b"]],
    ["Latijn (groep 3)", 3, ["3b"]],
  ]);
});

test("in de lesopdrachten: zonder leerkracht, met grootte en een clusternaam die nog vrij is", () => {
  const { students } = parseChoices(data, parseTable(pasted));
  const result = buildBlocks(data, students, 25);
  const applied = applyBlocks(data, result, [2, 3]);
  assert.deepEqual(applied.clusters, ["Keuzeblok 2", "Keuzeblok 3", "Keuzeblok 4"]);
  const added = applied.data.lessons.slice(1);
  assert.equal(added.length, applied.added);
  assert.ok(added.every((l) => l.teacher_ids.length === 0 && l.size && l.cluster));
  // Elk blok heeft één aantal lesuren (de clusters moeten evenveel uren hebben); zonder opgave 2.
  assert.deepEqual([...new Set(added.filter((l) => l.cluster === "Keuzeblok 3").map((l) => l.hours))], [3]);
  assert.deepEqual([...new Set(added.filter((l) => l.cluster === "Keuzeblok 4").map((l) => l.hours))], [2]);
});
