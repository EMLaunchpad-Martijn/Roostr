import assert from "node:assert/strict";
import { test } from "node:test";
import type { ActivityPlan } from "./activities";
import type { ExamPlan } from "./exams";
import type { SchoolData } from "./school-schema";
import { emptyDay, type SubstitutionDay } from "./substitutions";
import type { Placement } from "./types";
import { periodAt, whereAt } from "./where-now";

// Maandag 1 maart 2027: vijf lesuren, speeltijd na het 2de, middag na het 3de.
const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8.30", "9.20", "10.25", "13.00", "13.50"], closed: [], breaks_after: [1], lunch_after: 2, holidays: [] },
  teachers: [
    { id: "an", name: "Juf An", unavailable: [], wishes: [] },
    { id: "bert", name: "Meester Bert", unavailable: [], wishes: [] },
    { id: "carl", name: "Meester Carl", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 8, unavailable: [] },
  ],
  rooms: [
    { id: "r1", name: "A101", capacity: 20, type: "klas" },
    { id: "kk", name: "Keuken", capacity: 12, type: "keuken" },
  ],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
    { id: "kook", subject: "Koken", teacher_ids: ["bert"], class_ids: ["1b"], hours: 1, room_type: "keuken" },
  ],
} as unknown as SchoolData;
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "kook", day: 0, period: 0, room_id: "kk" },
  { lesson_id: "wisk", day: 0, period: 3, room_id: "r1" },
];
const none = { activities: null, exams: null };
const MONDAY = "2027-03-01";
const rows = (list: { name: string; kind: string; what: string; where: string; who: string }[]) => list.map((r) => [r.name, r.kind, r.what, r.where, r.who]);

test("het lesuur van nu: bezig, in een pauze, voor en na de school", () => {
  const h = (hh: number, mm: number) => periodAt(data.grid, hh * 60 + mm);
  assert.deepEqual(h(8, 0), { period: 0, during: false });
  assert.deepEqual(h(8, 45), { period: 0, during: true });
  assert.deepEqual(h(10, 15), { period: 2, during: false });
  assert.deepEqual(h(16, 0), { period: 4, during: false });
});

test("waar is wie op het eerste lesuur: elke klas en leerkracht met lokaal", () => {
  const at = whereAt(data, placements, MONDAY, emptyDay(), none, 0);
  assert.deepEqual(rows(at.classes), [
    ["1A", "les", "Wiskunde", "A101", "Juf An"],
    ["1B", "les", "Koken", "Keuken", "Meester Bert"],
  ]);
  assert.deepEqual(rows(at.teachers), [
    ["Juf An", "les", "Wiskunde", "A101", "1A"],
    ["Meester Bert", "les", "Koken", "Keuken", "1B"],
    ["Meester Carl", "vrij", "Geen les", "", ""],
  ]);
});

test("een afwezige leerkracht en haar vervanger, zonder reden; een les die wegvalt", () => {
  const day: SubstitutionDay = {
    absences: [{ teacherId: "an", part: null, note: "dokter" }],
    substitutions: [
      { lessonId: "wisk", period: 0, kind: "vervanger", substituteId: "carl", note: "" },
      { lessonId: "wisk", period: 3, kind: "vervalt", substituteId: null, note: "" },
    ],
  };
  const first = whereAt(data, placements, MONDAY, day, none, 0);
  assert.deepEqual(rows(first.classes)[0], ["1A", "les", "Wiskunde", "A101", "Meester Carl"]);
  assert.equal(first.classes[0].changed, true);
  assert.deepEqual(rows(first.teachers), [
    ["Juf An", "afwezig", "Afwezig", "", ""],
    ["Meester Bert", "les", "Koken", "Keuken", "1B"],
    ["Meester Carl", "vervanging", "Vervanging Wiskunde", "A101", "1A"],
  ]);
  assert.ok(!JSON.stringify(first).includes("dokter"));
  const fourth = whereAt(data, placements, MONDAY, day, none, 3);
  assert.deepEqual(rows(fourth.classes)[0], ["1A", "geen-les", "Geen les (valt weg)", "", ""]);
});

test("een uitstap met begeleider en een examen met toezichter", () => {
  const activities = { activities: [{ id: "a1", name: "Bosklassen", date: MONDAY, until: null, part: null, classIds: ["1b"], teacherIds: ["bert"] }] } as unknown as ActivityPlan;
  const trip = whereAt(data, placements, MONDAY, emptyDay(), { ...none, activities }, 0);
  assert.deepEqual(rows(trip.classes)[1], ["1B", "activiteit", "Bosklassen", "", ""]);
  assert.deepEqual(rows(trip.teachers)[1], ["Meester Bert", "activiteit", "Bosklassen", "", "1B"]);

  const exams = {
    name: "Examens",
    moments: [{ id: "m1", date: MONDAY, part: "voormiddag" }],
    perDay: 1,
    exams: [{ id: "e1", subject: "Wiskunde", classIds: ["1a"], hours: 2 }],
    slots: [{ examId: "e1", momentId: "m1" }],
    rooms: [{ momentId: "m1", classId: "1a", roomId: "r1" }],
    duties: [{ momentId: "m1", classId: "1a", teacherId: "carl" }],
  } as ExamPlan;
  const exam = whereAt(data, placements, MONDAY, emptyDay(), { ...none, exams }, 0);
  assert.deepEqual(rows(exam.classes)[0], ["1A", "examen", "Examen Wiskunde", "A101", ""]);
  assert.deepEqual(rows(exam.teachers), [
    ["Juf An", "vrij", "Geen les", "", ""],
    ["Meester Bert", "les", "Koken", "Keuken", "1B"],
    ["Meester Carl", "toezicht", "Toezicht examen", "A101", "1A"],
  ]);
  // In de namiddag heeft 1A geen gewone les meer (examendag).
  assert.deepEqual(rows(whereAt(data, placements, MONDAY, emptyDay(), { ...none, exams }, 3).classes)[0], ["1A", "geen-les", "Geen les", "", ""]);
});

test("begeleiding van leerlingen: de begeleider staat bij de klas, zonder de initialen; valt weg als ze afwezig is", () => {
  const care = {
    items: [{ id: "k1", staffId: "carl", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }],
    slots: [{ itemId: "k1", day: 0, period: 0 }],
  };
  const at = whereAt(data, placements, MONDAY, emptyDay(), { ...none, care }, 0);
  assert.deepEqual(rows(at.teachers)[2], ["Meester Carl", "begeleiding", "Begeleiding van leerlingen", "", "1A"]);
  assert.ok(!JSON.stringify(at).includes("J.D."));
  // Op een ander lesuur en zonder plan: gewoon geen les.
  assert.equal(whereAt(data, placements, MONDAY, emptyDay(), { ...none, care }, 1).teachers[2].kind, "vrij");
  const absent: SubstitutionDay = { absences: [{ teacherId: "carl", part: null, note: "" }], substitutions: [] };
  assert.equal(whereAt(data, placements, MONDAY, absent, { ...none, care }, 0).teachers[2].kind, "afwezig");
});

test("overleg: wie vergadert, staat er met de naam van het overleg", () => {
  const meetings = { meetings: [{ id: "m", name: "MDO 1A", staffIds: ["carl", "bert"], sessions: 1, slots: [{ day: 0, period: 1 }] }] };
  const at = whereAt(data, placements, MONDAY, emptyDay(), { ...none, meetings }, 1);
  assert.deepEqual(rows(at.teachers).slice(1), [
    ["Meester Bert", "overleg", "MDO 1A", "", ""],
    ["Meester Carl", "overleg", "MDO 1A", "", ""],
  ]);
});
