import assert from "node:assert/strict";
import { test } from "node:test";
import type { ActivityPlan } from "./activities";
import type { Booking } from "./bookings";
import type { ExamPlan } from "./exams";
import { occupied, roomDay, roomNow } from "./room-day";
import type { SchoolData } from "./school-schema";
import { emptyDay, type SubstitutionDay } from "./substitutions";
import type { Placement } from "./types";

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
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 3, room_type: "klas" },
    { id: "kook", subject: "Koken", teacher_ids: ["bert"], class_ids: ["1a", "1b"], hours: 1, room_type: "keuken" },
    { id: "frans", subject: "Frans", teacher_ids: ["an"], class_ids: ["1b"], hours: 1, room_type: "klas" },
  ],
} as unknown as SchoolData;
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "wisk", day: 0, period: 1, room_id: "r1" },
  { lesson_id: "kook", day: 0, period: 1, room_id: "kk" },
  { lesson_id: "frans", day: 0, period: 2, room_id: "r1" },
  { lesson_id: "wisk", day: 0, period: 4, room_id: "r1" },
];
const none = { activities: null, exams: null, pictos: null, bookings: [] as Booking[] };
const MONDAY = "2027-03-01";
const rows = (items: ReturnType<typeof roomDay>["items"]) => items.map((i) => [i.kind, i.start, i.end, i.title, i.classes, i.teacher]);

test("het deurbordje: lessen in het lokaal, een blok als één onderdeel, pauzes en vrije lesuren", () => {
  const day = roomDay(data, placements, MONDAY, emptyDay(), none, "r1");
  assert.equal(day.reason, null);
  assert.equal(day.room, "A101");
  assert.deepEqual(rows(day.items), [
    ["les", "8.30", "10.10", "Wiskunde", "1A", "Juf An"],
    ["speeltijd", "10.10", "10.25", "Speeltijd", "", ""],
    ["les", "10.25", "11.15", "Frans", "1B", "Juf An"],
    ["middag", "11.15", "13.00", "Middagpauze", "", ""],
    ["vrij", "13.00", "13.50", "Vrij", "", ""],
    ["les", "13.50", "14.40", "Wiskunde", "1A", "Juf An"],
  ]);
  assert.equal(day.items[0].periods, "1ste tot 2de lesuur");
  assert.equal(day.items[0].picto, "rekenen");
  // De keuken: alleen koken met beide klassen, de rest vrij.
  const kitchen = roomDay(data, placements, MONDAY, emptyDay(), none, "kk");
  assert.deepEqual(kitchen.items.find((i) => i.kind === "les")?.classes, "1A, 1B");
  assert.deepEqual(
    kitchen.items.filter((i) => i.kind === "vrij").map((i) => [i.start, i.end]),
    [["8.30", "9.20"], ["10.25", "11.15"], ["13.00", "14.40"]],
  );
});

test("een vervanger, een les die wegvalt en een reservatie in het vrijgekomen lokaal", () => {
  const day: SubstitutionDay = {
    absences: [{ teacherId: "an", part: null, note: "dokter" }],
    substitutions: [
      { lessonId: "wisk", period: 0, kind: "vervanger", substituteId: "carl", note: "" },
      { lessonId: "wisk", period: 1, kind: "vervanger", substituteId: "carl", note: "" },
      { lessonId: "frans", period: 2, kind: "vervalt", substituteId: null, note: "" },
      { lessonId: "wisk", period: 4, kind: "vervalt", substituteId: null, note: "" },
    ],
  };
  const booking: Booking = { id: "b1", date: MONDAY, roomId: "r1", period: 4, userId: "u", userName: "Meester Bert", note: "Toets 1B" };
  const result = roomDay(data, placements, MONDAY, day, { ...none, bookings: [booking] }, "r1");
  const items = result.items.filter((i) => i.kind !== "speeltijd" && i.kind !== "middag");
  assert.deepEqual(
    items.map((i) => [i.kind, i.title, i.teacher, i.status]),
    [
      ["les", "Wiskunde", "Meester Carl", "vervanger"],
      ["les", "Frans", "", "vervalt"],
      ["vrij", "Vrij", "", "gewoon"],
      ["reservatie", "Toets 1B", "Meester Bert", "gewoon"],
    ],
  );
  // Geen notitie van de afwezigheid op het bordje.
  assert.ok(!JSON.stringify(result).includes("dokter"));
  assert.equal(occupied(items[1]), false);
  assert.equal(occupied(items[3]), true);
});

test("een examen in het lokaal met de toezichter; een klas op uitstap maakt het lokaal vrij", () => {
  const exams = {
    name: "Examens",
    moments: [{ id: "m1", date: MONDAY, part: "voormiddag" }],
    perDay: 1,
    exams: [{ id: "e1", subject: "Wiskunde", classIds: ["1a"], hours: 2 }],
    slots: [{ examId: "e1", momentId: "m1" }],
    rooms: [{ momentId: "m1", classId: "1a", roomId: "kk" }],
    duties: [{ momentId: "m1", classId: "1a", teacherId: "carl" }],
  } as ExamPlan;
  const kitchen = roomDay(data, placements, MONDAY, emptyDay(), { ...none, exams }, "kk");
  assert.deepEqual(rows(kitchen.items).slice(0, 1), [["examen", "8.30", "11.15", "Examen Wiskunde", "1A", "Meester Carl"]]);
  // In A101 heeft 1A geen wiskunde meer (examendag), 1B wel nog Frans.
  const r1 = roomDay(data, placements, MONDAY, emptyDay(), { ...none, exams }, "r1");
  assert.deepEqual(r1.items.filter((i) => i.kind === "les").map((i) => [i.title, i.classes]), [["Frans", "1B"]]);

  const activities = { activities: [{ id: "a1", name: "Bosklassen", date: MONDAY, until: null, part: null, classIds: ["1b"], teacherIds: [] }] } as unknown as ActivityPlan;
  const trip = roomDay(data, placements, MONDAY, emptyDay(), { ...none, activities }, "r1");
  assert.deepEqual(trip.items.filter((i) => i.kind === "les").map((i) => i.title), ["Wiskunde", "Wiskunde"]);
});

test("wat er nu gebeurt en wat er daarna komt; geen school", () => {
  const { items } = roomDay(data, placements, MONDAY, emptyDay(), none, "r1");
  const at = (h: number, m: number) => roomNow(items, h * 60 + m);
  assert.deepEqual([at(9, 0).current?.title, at(9, 0).next?.title], ["Wiskunde", "Frans"]);
  // In de speeltijd: niets bezig, Frans komt.
  assert.deepEqual([at(10, 15).current, at(10, 15).next?.title], [null, "Frans"]);
  assert.deepEqual([at(13, 10).current?.kind, at(13, 10).next?.title], ["vrij", "Wiskunde"]);
  assert.deepEqual([at(15, 0).current, at(15, 0).next], [null, null]);
  assert.equal(roomDay(data, placements, "2027-03-06", emptyDay(), none, "r1").reason, "Op deze dag is er geen school.");
});

test("begeleiding in de keuken op het deurbordje: met de begeleider, zonder leerling; afwezig = vrij", () => {
  const care = [{ roomId: "kk", day: 0, period: 3, staffId: "carl" }];
  const kitchen = roomDay(data, placements, MONDAY, emptyDay(), { ...none, care }, "kk");
  const item = kitchen.items.find((i) => i.first === 3);
  assert.deepEqual([item?.kind, item?.title, item?.teacher, item?.classes], ["les", "Begeleiding", "Meester Carl", ""]);
  const away: SubstitutionDay = { ...emptyDay(), absences: [{ teacherId: "carl", part: null, note: "" }] };
  assert.equal(roomDay(data, placements, MONDAY, away, { ...none, care }, "kk").items.find((i) => i.first === 3)?.kind, "vrij");
  assert.equal(roomDay(data, placements, "2027-03-02", emptyDay(), { ...none, care }, "kk").items.some((i) => i.title === "Begeleiding"), false, "dinsdag niet");
});
