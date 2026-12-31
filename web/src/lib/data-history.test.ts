import assert from "node:assert/strict";
import { test } from "node:test";
import { dataChanges, dataSize } from "./data-history";
import type { SchoolData } from "./school-schema";

const base = {
  grid: { days: ["ma", "di"], periods: ["8.30", "9.20"], closed: [], holidays: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
  ],
  classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
  rooms: [{ id: "r1", name: "A101", capacity: 20, type: "klas" }],
  lessons: [{ id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 4, room_type: "klas" }],
} as unknown as SchoolData;

test("niets veranderd", () => {
  assert.deepEqual(dataChanges(base, structuredClone(base)), []);
});

test("wat erbij kwam, wegging en veranderde, per onderdeel", () => {
  const after = structuredClone(base);
  after.teachers = [{ ...after.teachers[0], name: "An Peeters" }, { id: "cas", name: "Cas", unavailable: [], wishes: [] }] as SchoolData["teachers"];
  after.lessons.push({ id: "fr", subject: "Frans", teacher_ids: ["cas"], class_ids: ["1a"], hours: 2, room_type: "klas" } as SchoolData["lessons"][number]);
  after.lessons.push({ id: "ned", subject: "Nederlands", teacher_ids: ["cas"], class_ids: ["1a"], hours: 4, room_type: "klas" } as SchoolData["lessons"][number]);
  after.grid = { ...after.grid, periods: ["8.30", "9.20", "10.20"], holidays: [{ name: "Kerst", start: "2026-12-21", end: "2027-01-01" }] };
  after.weights = { gaten: 5 } as SchoolData["weights"];
  assert.deepEqual(dataChanges(base, after), [
    "2 lesopdrachten erbij",
    "1 leerkracht erbij, 1 leerkracht weg, 1 leerkracht gewijzigd",
    "de dagindeling gewijzigd",
    "vakanties of vrije dagen gewijzigd",
    "de voorkeuren gewijzigd",
  ]);
});

test("hoeveel er in een versie staat", () => {
  assert.equal(dataSize(base), "2 leerkrachten, 1 klas, 1 lokaal, 1 lesopdracht");
});
