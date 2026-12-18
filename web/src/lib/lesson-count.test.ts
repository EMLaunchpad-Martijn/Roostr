import assert from "node:assert/strict";
import { test } from "node:test";
import { countLessons, examDaysOf, lastDayBeforeBreak, monthLabel, nextExamDay } from "./lesson-count";
import type { ExamPlan } from "./exams";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

const data = {
  grid: {
    days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"],
    periods: ["8:25", "9:15", "10:20"],
    closed: [],
    lunch_after: 1,
    // Vrijdag 5 maart vrij, en 1A op uitstap op dinsdag 9 maart.
    holidays: [
      { name: "Vrije dag", start: "2027-03-05", end: "2027-03-05" },
      { name: "Uitstap", start: "2027-03-09", end: "2027-03-09", class_ids: ["1a"] },
      { name: "Paasvakantie", start: "2027-03-29", end: "2027-04-09" },
    ],
  },
  teachers: [{ id: "an", name: "An", unavailable: [], wishes: [] }],
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 8, unavailable: [] },
  ],
  rooms: [{ id: "r1", name: "A101", capacity: 20, type: "klas" }],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
    { id: "frans", subject: "Frans", teacher_ids: ["an"], class_ids: ["1b"], hours: 1, room_type: "klas" },
    { id: "lo", subject: "LO", teacher_ids: ["an"], class_ids: ["1a", "1b"], hours: 1, room_type: "klas" },
  ],
} as unknown as SchoolData;
// Wiskunde 1A op dinsdag en vrijdag, Frans 1B op dinsdag.
const placements: Placement[] = [
  { lesson_id: "wisk", day: 1, period: 0, room_id: "r1" },
  { lesson_id: "wisk", day: 4, period: 0, room_id: "r1" },
  { lesson_id: "frans", day: 1, period: 1, room_id: "r1" },
  { lesson_id: "lo", day: 1, period: 2, room_id: "r1" },
];

test("lessen tellen: vrije dagen, uitstappen van de klas en examendagen vallen weg", () => {
  // Maandag 1 tot en met vrijdag 12 maart: twee weken.
  const all = countLessons(data, placements, "2027-03-01", "2027-03-12", {});
  assert.deepEqual(all.months, ["2027-03"]);
  assert.equal(all.schoolDays, 9);
  const byId = Object.fromEntries(all.rows.map((r) => [r.lessonId, r.total]));
  // Wiskunde: di 2, vr 5 (vrij), di 9 (uitstap 1A), vr 12 -> 2. Frans: di 2 en di 9 -> 2.
  assert.deepEqual(byId, { wisk: 2, frans: 2, lo: 2 });
  assert.deepEqual(all.rows.map((r) => r.label), ["Frans (1B)", "LO (1A, 1B)", "Wiskunde (1A)"]);
  // LO samen met 1B gaat door op de uitstap van 1A, maar 1A is er niet bij.
  const forA = Object.fromEntries(countLessons(data, placements, "2027-03-01", "2027-03-12", { classId: "1a" }).rows.map((r) => [r.lessonId, r.total]));
  assert.deepEqual(forA, { lo: 1, wisk: 2 });

  const exams: ExamPlan = {
    name: "Examens",
    moments: [{ id: "m1", date: "2027-03-12", part: "voormiddag" }],
    perDay: 1,
    exams: [{ id: "e1", subject: "Wiskunde", classIds: ["1a"], hours: 2 }],
    slots: [{ examId: "e1", momentId: "m1" }],
  };
  assert.equal(countLessons(data, placements, "2027-03-01", "2027-03-12", { classId: "1a" }, exams).rows.find((r) => r.lessonId === "wisk")!.total, 1);
  assert.deepEqual([...examDaysOf(exams).get("2027-03-12")!], ["1a"]);
  assert.equal(nextExamDay(exams, "2027-03-01"), "2027-03-12");
  assert.equal(nextExamDay(exams, "2027-03-13"), null);
  assert.equal(countLessons(data, placements, "2027-03-01", "2027-03-12", { teacherId: "nobody" }).rows.length, 0);
});

test("over meerdere maanden, en de laatste lesdag voor de vakantie", () => {
  const span = countLessons(data, placements, "2027-03-22", "2027-04-16", { classId: "1b" });
  assert.deepEqual(span.months, ["2027-03", "2027-04"]);
  // Frans op di 23 maart, (paasvakantie), di 13 april.
  assert.deepEqual(span.rows.find((r) => r.lessonId === "frans")!.perMonth, [1, 1]);
  assert.equal(lastDayBeforeBreak(data, "2027-03-01", "2027-06-30"), "2027-03-04");
  assert.equal(lastDayBeforeBreak(data, "2027-03-08", "2027-06-30"), "2027-03-26");
  assert.equal(lastDayBeforeBreak(data, "2027-04-12", "2027-04-20"), null);
  assert.equal(monthLabel("2027-01", false), "jan");
  assert.equal(monthLabel("2027-01", true), "jan 2027");
  assert.deepEqual(countLessons(data, placements, "2027-03-12", "2027-03-01", {}).rows, []);
});

test("met een roosterwissel telt elke dag het rooster dat dan geldt", () => {
  // Vanaf maandag 8 maart staat Frans 1B op maandag in plaats van dinsdag.
  const later: Placement[] = [{ lesson_id: "frans", day: 0, period: 1, room_id: "r1" }];
  const count = countLessons(data, (d) => (d >= "2027-03-08" ? later : placements), "2027-03-01", "2027-03-12", { classId: "1b" });
  // Oud: di 2 maart. Nieuw: ma 8 maart (di 9 telt niet meer).
  assert.equal(count.rows.find((r) => r.lessonId === "frans")!.total, 2);
  assert.equal(count.rows.find((r) => r.lessonId === "lo")!.total, 1);
});
