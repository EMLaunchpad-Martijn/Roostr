import assert from "node:assert/strict";
import { test } from "node:test";
import type { SchoolData } from "./school-schema";
import { studentWeek } from "./student-week";
import type { Placement } from "./types";

const data = {
  grid: { days: ["ma", "di"], periods: ["8.30", "9.20"], closed: [], breaks_after: [], lunch_after: null, holidays: [] },
  teachers: [
    { id: "an", name: "Juf An", unavailable: [], wishes: [] },
    { id: "kine", name: "Kine Karel", role: "therapeut", unavailable: [], wishes: [] },
    { id: "logo", name: "Logo Lies", role: "therapeut", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 8, unavailable: [] },
  ],
  rooms: [],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
    { id: "kook", subject: "Koken", teacher_ids: ["an"], class_ids: ["1b"], hours: 1, room_type: "klas" },
  ],
} as unknown as SchoolData;
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r" },
  { lesson_id: "wisk", day: 1, period: 1, room_id: "r" },
  { lesson_id: "kook", day: 0, period: 1, room_id: "r" },
];
const plan = {
  items: [
    { id: "k", staffId: "kine", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] },
    { id: "l", staffId: "logo", label: "j.d.", classIds: ["1a"], sessions: 1, avoid: [] },
    { id: "x", staffId: "logo", label: "J.D.", classIds: ["1b"], sessions: 1, avoid: [] },
  ],
  slots: [
    { itemId: "k", day: 0, period: 0 },
    { itemId: "l", day: 1, period: 0 },
    { itemId: "x", day: 0, period: 1 },
  ],
};

test("het weekrooster van een leerling: de klas, met alle begeleiding van dezelfde leerling", () => {
  const week = studentWeek(data, placements, plan, "k", null, null)!;
  assert.equal(week.className, "1A");
  assert.deepEqual(week.staffIds, ["kine", "logo"]);
  // Maandag 1ste: kine in de plaats van Wiskunde (doorstreept).
  assert.deepEqual(week.cells[0][0].map((c) => [c.subject, c.teacher, !!c.care, !!c.missed]), [
    ["Begeleiding", "Kine Karel", true, false],
    ["Wiskunde", "Juf An", false, true],
  ]);
  // Dinsdag 1ste: logo in een uur zonder les. Een leerling met dezelfde initialen in 1B telt niet.
  assert.deepEqual(week.cells[1][0].map((c) => c.subject), ["Begeleiding"]);
  assert.deepEqual(week.cells[0][1], []);
  assert.deepEqual(week.cells[1][1].map((c) => [c.subject, !!c.missed]), [["Wiskunde", false]]);
  assert.equal(studentWeek(data, placements, plan, "bestaat-niet", null, null), null);
});
