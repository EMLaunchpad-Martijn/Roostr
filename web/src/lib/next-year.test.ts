import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSchoolYear, nextYearData, nextYearName } from "./next-year";
import type { SchoolData } from "./school-schema";

test("het volgende schooljaar en de naam van de kopie", () => {
  assert.equal(nextSchoolYear("2026-12-18"), 2027);
  assert.equal(nextSchoolYear("2027-03-01"), 2027);
  assert.equal(nextSchoolYear("2027-08-31"), 2027);
  assert.equal(nextSchoolYear("2027-09-01"), 2028);
  assert.equal(nextYearName("De Brug", 2027), "De Brug 2027-2028");
  assert.equal(nextYearName("De Brug 2026-2027", 2027), "De Brug 2027-2028");
  assert.equal(nextYearName("De Brug 2026-27", 2027), "De Brug 2027-2028");
});

test("de kopie houdt de gegevens en vervangt de vrije dagen", () => {
  const data = {
    grid: { days: ["ma"], periods: ["8.30"], closed: [], breaks_after: [], lunch_after: null, holidays: [{ name: "Studiedag", start: "2027-02-03", end: "2027-02-03" }] },
    teachers: [{ id: "an", name: "Juf An", unavailable: [{ day: 0, period: 0 }], wishes: [] }],
    classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
    rooms: [],
    lessons: [{ id: "w", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" }],
  } as unknown as SchoolData;
  const next = nextYearData(data, 2027, true);
  assert.deepEqual(next.teachers, data.teachers);
  assert.deepEqual(next.lessons, data.lessons);
  assert.ok(next.grid.holidays!.some((h) => h.name === "Kerstvakantie" && h.start.startsWith("2027-12")));
  assert.ok(!next.grid.holidays!.some((h) => h.name === "Studiedag"));
  assert.equal(data.grid.holidays!.length, 1, "het origineel blijft ongemoeid");
  assert.deepEqual(nextYearData(data, 2027, false).grid.holidays, []);
});
