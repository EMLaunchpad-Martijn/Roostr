import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultMonday, mondayIso, publicWeek, shiftWeek } from "./public-week";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

// Twee dagen (ma, di) van vier lesuren; de middag begint na het tweede lesuur.
const data = {
  grid: {
    days: ["ma", "di"],
    periods: ["8.30", "9.20", "13.00", "13.50"],
    closed: [],
    breaks_after: [],
    lunch_after: 1,
    holidays: [
      // Maandag 11 januari: namiddag vrij voor de hele school. Dinsdag 12 januari: 1A op uitstap.
      { name: "Pedagogische studiedag", start: "2027-01-11", end: "2027-01-11", part: "namiddag" },
      { name: "Uitstap", start: "2027-01-12", end: "2027-01-12", class_ids: ["1a"] },
    ],
  },
  teachers: [{ id: "an", name: "Juf An", unavailable: [], wishes: [] }],
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 8, unavailable: [] },
  ],
  rooms: [{ id: "r", name: "Lokaal 1", capacity: 20, type: "klas" }],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 3, room_type: "klas" },
    { id: "lo", subject: "LO", teacher_ids: ["an"], class_ids: ["1a", "1b"], hours: 1, room_type: "klas" },
  ],
} as unknown as SchoolData;
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r" },
  { lesson_id: "wisk", day: 0, period: 2, room_id: "r" },
  { lesson_id: "wisk", day: 1, period: 1, room_id: "r" },
  { lesson_id: "lo", day: 1, period: 3, room_id: "r" },
];
const published = [{ status: "gepubliceerd" as const, validFrom: null, placements }];

test("het weekrooster voor ouders laat lessen op vrije dagen en in vrije dagdelen weg", () => {
  const week = publicWeek(data, published, "1a", "2027-01-11", { showTeachers: true, pictos: null });
  assert.equal(week.hasSchedule, true);
  assert.deepEqual(
    week.days.map((d) => d.note),
    ["Pedagogische studiedag (namiddag)", "Uitstap"],
  );
  // Maandag: de les van de voormiddag blijft, die van de namiddag valt weg.
  assert.equal(week.cells[0][0][0].subject, "Wiskunde");
  assert.equal(week.cells[0][0][0].teacher, "Juf An");
  assert.equal(week.cells[0][2].length, 0);
  // Dinsdag: 1A is op uitstap. De les met 1A en 1B gaat door voor 1B, maar niet voor 1A.
  assert.equal(week.cells[1][1].length, 0);
  assert.equal(week.cells[1][3].length, 0);
  // Voor 1B gaat LO op dinsdag gewoon door, en de uitstap staat er niet bij.
  const other = publicWeek(data, published, "1b", "2027-01-11", { showTeachers: true, pictos: null });
  assert.equal(other.cells[1][3][0].subject, "LO");
  assert.deepEqual(other.days.map((d) => d.note), ["Pedagogische studiedag (namiddag)", null]);
});

test("zonder namen van leerkrachten, en zonder gepubliceerd rooster", () => {
  const week = publicWeek(data, published, "1a", "2027-01-18", { showTeachers: false, pictos: null });
  assert.equal(week.cells[0][2][0].subject, "Wiskunde");
  assert.equal(week.cells[0][2][0].teacher, "");
  assert.equal(week.cells[0][2][0].room, "Lokaal 1");
  const concept = [{ status: "concept" as const, validFrom: null, placements }];
  assert.equal(publicWeek(data, concept, "1a", "2027-01-18", { showTeachers: true, pictos: null }).hasSchedule, false);
  // Een roosterwissel vanaf dinsdag: maandag nog niets, dinsdag het nieuwe rooster.
  const later = [{ status: "gepland" as const, validFrom: "2027-01-19", placements }];
  const switched = publicWeek(data, later, "1a", "2027-01-18", { showTeachers: true, pictos: null });
  assert.equal(switched.cells[0][0].length, 0);
  assert.equal(switched.cells[1][1][0].subject, "Wiskunde");
});

test("welke week standaard getoond wordt", () => {
  assert.equal(mondayIso("2027-01-14", "2027-01-01"), "2027-01-11");
  assert.equal(mondayIso("geen datum", "2027-01-14"), "2027-01-11");
  assert.equal(defaultMonday("2027-01-13"), "2027-01-11");
  // In het weekend al de volgende week.
  assert.equal(defaultMonday("2027-01-16"), "2027-01-18");
  assert.equal(defaultMonday("2027-01-17"), "2027-01-18");
  assert.equal(shiftWeek("2027-01-11", -1), "2027-01-04");
});
