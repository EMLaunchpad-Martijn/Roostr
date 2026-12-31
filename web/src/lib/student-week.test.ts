import assert from "node:assert/strict";
import { test } from "node:test";
import type { SchoolData } from "./school-schema";
import type { StagePlan } from "./stages";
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
  const week = studentWeek(data, placements, plan, { item: "k" }, null, null)!;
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
  assert.equal(studentWeek(data, placements, plan, { item: "bestaat-niet" }, null, null), null);
});

const stagePlan: StagePlan = {
  placements: [
    // Elke dinsdag op stage, voor J.D. uit 1A (ook met andere hoofdletters).
    { id: "st", label: "j.d.", classId: "1a", place: "Bakkerij Peeters", town: "Gent", start: "2027-01-11", end: "2027-03-26", weekdays: [1], mentorId: "an", visits: 2, length: 2 },
    // Een stage die al voorbij is telt niet; een leerling met dezelfde initialen in 1B ook niet.
    { id: "oud", label: "J.D.", classId: "1a", place: "Garage Oud", town: "Aalst", start: "2026-09-01", end: "2026-10-30", weekdays: [0], mentorId: "an", visits: 1, length: 2 },
    { id: "ander", label: "J.D.", classId: "1b", place: "Tuincentrum", town: "Gent", start: "2027-01-11", end: "2027-03-26", weekdays: [0], mentorId: null, visits: 1, length: 2 },
  ],
  visits: [],
};

test("het weekrooster van een leerling op stage: de stagedag in de plaats van de lessen en de begeleiding", () => {
  const week = studentWeek(data, placements, plan, { item: "k" }, null, null, { plan: stagePlan, today: "2026-12-18" })!;
  assert.deepEqual(week.stages.map((s) => [s.place, s.town]), [["Bakkerij Peeters", "Gent"]]);
  assert.match(week.stages[0].when, /elke dinsdag/);
  assert.deepEqual(week.staffIds, ["kine", "logo", "an"]);
  // Maandag blijft zoals het was.
  assert.deepEqual(week.cells[0][0].map((c) => c.subject), ["Begeleiding", "Wiskunde"]);
  // Dinsdag: elk lesuur stage, Wiskunde doorstreept, en de logo van dinsdag gaat niet door.
  assert.deepEqual(week.cells[1][0].map((c) => [c.subject, c.teacher, c.room, !!c.stage]), [["Stage", "Bakkerij Peeters", "Gent", true]]);
  assert.deepEqual(week.cells[1][1].map((c) => [c.subject, !!c.missed]), [
    ["Stage", false],
    ["Wiskunde", true],
  ]);
});

test("het weekrooster van een leerling via de stage, ook zonder begeleiding", () => {
  const week = studentWeek(data, placements, { items: [], slots: [] }, { stage: "st" }, null, null, { plan: stagePlan, today: "2026-12-18" })!;
  assert.equal(week.label, "j.d.");
  assert.equal(week.className, "1A");
  assert.deepEqual(week.staffIds, ["an"]);
  assert.deepEqual(week.cells[1][0].map((c) => c.subject), ["Stage"]);
  // Een gesloten lesuur krijgt geen stage.
  const shut = { ...data, grid: { ...data.grid, closed: [{ day: 1, period: 0 }] } } as SchoolData;
  assert.deepEqual(studentWeek(shut, placements, { items: [], slots: [] }, { stage: "st" }, null, null, { plan: stagePlan, today: "2026-12-18" })!.cells[1][0], []);
  // Na de stage: niets meer op dinsdag. Een stage die niet bestaat: geen weekrooster.
  const later = studentWeek(data, placements, { items: [], slots: [] }, { stage: "st" }, null, null, { plan: stagePlan, today: "2027-04-01" })!;
  assert.deepEqual(later.stages, []);
  assert.deepEqual(later.cells[1][1].map((c) => c.subject), ["Wiskunde"]);
  assert.equal(studentWeek(data, placements, plan, { stage: "weg" }, null, null, { plan: stagePlan, today: "2026-12-18" }), null);
});

test("per leerling: begeleiding en stages van dezelfde leerling samen, voorbije stages niet", async () => {
  const { studentSummaries } = await import("./student-week");
  const list = studentSummaries(data, plan, stagePlan, "2026-12-18");
  assert.deepEqual(
    list.map((s) => [s.label, s.classIds, s.care.map((i) => i.id), s.stages.map((p) => p.id)]),
    [
      ["J.D.", ["1a"], ["k", "l"], ["st"]],
      ["J.D.", ["1b"], ["x"], ["ander"]],
    ],
  );
  // Een leerling met alleen een stage staat er ook.
  const only = studentSummaries(data, { items: [], slots: [] }, stagePlan, "2026-12-18");
  assert.deepEqual(only.map((s) => [s.label, s.stages.length]), [["j.d.", 1], ["J.D.", 1]]);
});

test("wat een leerling per week mist: per vak, met de lesuren van de klas; in de klas telt niet", async () => {
  const { missedPerWeek, missedText, missesMuch } = await import("./student-week");
  const items = [
    { id: "k", staffId: "kine", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] },
    { id: "i", staffId: "logo", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [], inClass: true },
  ];
  const slots = [
    { itemId: "k", day: 0, period: 0 },
    { itemId: "i", day: 1, period: 1 },
  ];
  const missed = missedPerWeek(data, placements, items, slots);
  assert.deepEqual(missed, [{ subject: "Wiskunde", missed: 1, total: 2 }]);
  assert.equal(missedText(missed[0]), "Wiskunde 1 van 2 uur");
  assert.ok(missesMuch(missed[0]), "de helft van Wiskunde");
  const week = studentWeek(data, placements, plan, { item: "k" }, null, null);
  assert.deepEqual(week?.missed.map(missedText), ["Wiskunde 1 van 2 uur"]);
});

test("het weekrooster van een leerling die op vaste uren niet op school is", () => {
  const withAway = { ...plan, away: [{ id: "a", label: "J.D.", classId: "1a", slots: [{ day: 1, period: 1 }] }] };
  const week = studentWeek(data, placements, withAway, { item: "k" }, null, null);
  const cell = week!.cells[1][1];
  assert.equal(cell[0].subject, "Niet op school");
  assert.ok(cell.slice(1).every((c) => c.missed), "de les van dat uur mist de leerling");
});

test("het weekrooster van een leerling die alleen niet altijd op school is (zonder begeleiding)", () => {
  const withAway = { ...plan, away: [{ id: "a", label: "P.Q.", classId: "1a", slots: [{ day: 0, period: 0 }] }] };
  const week = studentWeek(data, placements, withAway, { away: "a" }, null, null);
  assert.equal(week?.label, "P.Q.");
  assert.equal(week?.cells[0][0][0].subject, "Niet op school");
  assert.equal(studentWeek(data, placements, withAway, { away: "weg" }, null, null), null);
});
