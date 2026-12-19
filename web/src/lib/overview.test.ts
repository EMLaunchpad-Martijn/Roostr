import assert from "node:assert/strict";
import { test } from "node:test";
import { overviewRows, subjectShort } from "./overview";
import type { Placement } from "./types";

const school = {
  grid: { days: ["Ma", "Di"], periods: ["1", "2"], closed: [] },
  teachers: [
    { id: "an", name: "Mevr. Peeters", unavailable: [], wishes: [] },
    { id: "bert", name: "Dhr. Janssens", unavailable: [], wishes: [], code: "JS" },
  ],
  classes: [
    { id: "1a", name: "1A", size: 20, unavailable: [] },
    { id: "1b", name: "1B", size: 20, unavailable: [] },
  ],
  rooms: [{ id: "k1", name: "K1", type: "klas", capacity: 25 }],
  lessons: [
    { id: "wis", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" },
    { id: "lo", subject: "Lichamelijke opvoeding", teacher_ids: ["bert"], class_ids: ["1a", "1b"], hours: 1, room_type: "klas" },
    { id: "aard", subject: "Aardrijkskunde", teacher_ids: ["an"], class_ids: ["1b"], hours: 1, room_type: "klas", week: "A" },
    { id: "gesch", subject: "Geschiedenis", teacher_ids: ["an"], class_ids: ["1b"], hours: 1, room_type: "klas", week: "B" },
  ],
} as unknown as Parameters<typeof overviewRows>[0];
const rooster: Placement[] = [
  { lesson_id: "wis", day: 0, period: 0, room_id: "k1" },
  { lesson_id: "lo", day: 0, period: 1, room_id: "k1" },
  { lesson_id: "aard", day: 1, period: 0, room_id: "k1" },
  { lesson_id: "gesch", day: 1, period: 0, room_id: "k1" },
];

test("korte namen voor vakken", () => {
  assert.equal(subjectShort("Wiskunde"), "Wis");
  assert.equal(subjectShort("PAV"), "PAV");
  assert.equal(subjectShort("Lichamelijke opvoeding"), "LO");
  assert.equal(subjectShort("Mens en samenleving"), "MS");
  assert.equal(subjectShort("  "), "");
});

test("per leerkracht de klassen, per klas vak en leerkracht, per lokaal klas en leerkracht", () => {
  const teachers = overviewRows(school, rooster, "leerkracht");
  assert.deepEqual(teachers.map((r) => r.name), ["Mevr. Peeters", "Dhr. Janssens"]);
  assert.deepEqual(teachers[0].cells, [["1A", ""], ["1B", ""]], "A- en B-week met dezelfde klas: één keer");
  assert.deepEqual(teachers[1].cells[0], ["", "1A, 1B"]);
  const classes = overviewRows(school, rooster, "klas");
  assert.deepEqual(classes[0].cells[0], ["Wis PEE", "LO JS"]);
  assert.equal(classes[1].cells[1][0], "Aar PEE / Ges PEE", "twee weken op hetzelfde uur");
  const rooms = overviewRows(school, rooster, "lokaal");
  assert.deepEqual(rooms[0].cells[0], ["1A PEE", "1A, 1B JS"]);
});

test("een les die niet meer bestaat of buiten de dagindeling valt, telt niet", () => {
  const rows = overviewRows(school, [...rooster, { lesson_id: "weg", day: 0, period: 0, room_id: "k1" }, { lesson_id: "wis", day: 4, period: 0, room_id: "k1" }], "leerkracht");
  assert.deepEqual(rows[0].cells[0], ["1A", ""]);
});
