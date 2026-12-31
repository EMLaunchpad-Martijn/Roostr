import assert from "node:assert/strict";
import { test } from "node:test";
import { classDay, classWeek } from "./class-day";
import type { ExamPlan } from "./exams";
import { autoPicto, cleanPictoChoices, pictoFor, pictos, subjectPictoKeys } from "./pictos";
import type { SchoolData } from "./school-schema";
import { emptyDay } from "./substitutions";
import type { Placement } from "./types";

// Maandag 1 maart 2027: vier lesuren, speeltijd na het 2de, middag na het 3de.
const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8.30", "9.20", "10.25", "13.00", "13.50"], closed: [], breaks_after: [1], lunch_after: 2, holidays: [] },
  teachers: [
    { id: "an", name: "Juf An", unavailable: [], wishes: [] },
    { id: "bert", name: "Meester Bert", unavailable: [], wishes: [] },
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
    { id: "kook", subject: "Koken", teacher_ids: ["bert"], class_ids: ["1a", "1b"], hours: 1, room_type: "keuken" },
    { id: "frans", subject: "Frans", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" },
  ],
} as unknown as SchoolData;
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "kook", day: 0, period: 1, room_id: "kk" },
  { lesson_id: "frans", day: 0, period: 2, room_id: "r1" },
  { lesson_id: "wisk", day: 0, period: 4, room_id: "r1" },
];
const none = { activities: null, exams: null, pictos: null };
const MONDAY = "2027-03-01";

test("de dag van een klas: lessen met pictogram, pauzes, een tussenuur en naar huis", () => {
  const day = classDay(data, placements, MONDAY, emptyDay(), none, "1a");
  assert.equal(day.reason, null);
  assert.deepEqual(
    day.items.map((i) => [i.kind, i.start, i.end, i.title, i.picto]),
    [
      ["les", "8.30", "9.20", "Wiskunde", "rekenen"],
      ["les", "9.20", "10.10", "Koken", "koken"],
      ["speeltijd", "10.10", "10.25", "Speeltijd", "speeltijd"],
      ["les", "10.25", "11.15", "Frans", "vreemde-taal"],
      ["middag", "11.15", "13.00", "Middagpauze", "middag"],
      ["tussenuur", "13.00", "13.50", "Geen les", "vrij"],
      ["les", "13.50", "14.40", "Wiskunde", "rekenen"],
      ["einde", "14.40", null, "Naar huis", "naar-huis"],
    ],
  );
  const frans = day.items.find((i) => i.title === "Frans")!;
  assert.equal(frans.text, "FR");
  assert.deepEqual(frans.lessons.map((l) => [l.teacher, l.room, l.status]), [["Juf An", "A101", "gewoon"]]);
});

test("een afwezige leerkracht: vervanger, studie, een les die wegvalt, of nog niet geregeld; zonder notities", () => {
  const day = {
    absences: [{ teacherId: "an", part: null, note: "Ziek" }],
    substitutions: [
      { lessonId: "wisk", period: 0, kind: "vervanger" as const, substituteId: "bert", note: "Taak in de map" },
      { lessonId: "frans", period: 2, kind: "opvang" as const, substituteId: null, note: "" },
      { lessonId: "wisk", period: 4, kind: "vervalt" as const, substituteId: null, note: "" },
    ],
    duties: [],
  };
  const result = classDay(data, placements, MONDAY, day, none, "1a");
  const lessons = result.items.flatMap((i) => i.lessons.map((l) => [i.start, l.subject, l.teacher, l.absent, l.status]));
  assert.deepEqual(lessons, [
    ["8.30", "Wiskunde", "Meester Bert", "Juf An", "vervanger"],
    ["9.20", "Koken", "Meester Bert", "", "gewoon"],
    ["10.25", "Frans", "", "Juf An", "opvang"],
    ["13.50", "Wiskunde", "", "Juf An", "vervalt"],
  ]);
  assert.ok(!JSON.stringify(result).includes("Ziek") && !JSON.stringify(result).includes("Taak"));
  const open = classDay(data, placements, MONDAY, { ...day, substitutions: [] }, none, "1a");
  assert.equal(open.items[0].lessons[0].status, "open");
  assert.equal(open.items[0].lessons[0].teacher, "");
});

test("een uitstap in de namiddag en stage in de voormiddag (een vrije periode voor de klas)", () => {
  const activities = { activities: [{ id: "z", name: "Zwembad", date: MONDAY, until: null, part: "namiddag" as const, classIds: ["1a"], teacherIds: ["an"] }] };
  const withStage = {
    ...data,
    grid: { ...data.grid, holidays: [{ name: "Stage", start: MONDAY, end: MONDAY, part: "voormiddag" as const, class_ids: ["1a"] }] },
  } as SchoolData;
  const day = classDay(withStage, placements, MONDAY, emptyDay(), { ...none, activities }, "1a");
  assert.deepEqual(
    day.items.map((i) => [i.kind, i.start, i.end, i.title, i.picto]),
    [
      ["vrij", "8.30", "11.15", "Stage", "stage"],
      ["middag", "11.15", "13.00", "Middagpauze", "middag"],
      ["activiteit", "13.00", "14.40", "Zwembad", "uitstap"],
      ["einde", "14.40", null, "Naar huis", "naar-huis"],
    ],
  );
  // 1B gaat niet mee: die heeft gewoon koken.
  assert.deepEqual(classDay(withStage, placements, MONDAY, emptyDay(), { ...none, activities }, "1b").items.map((i) => i.title), ["Koken", "Naar huis"]);
});

test("een examendag: het examen in de voormiddag, geen gewone les meer", () => {
  const exams: ExamPlan = {
    name: "Examens",
    moments: [{ id: "m1", date: MONDAY, part: "voormiddag" }],
    perDay: 1,
    exams: [{ id: "e1", subject: "Wiskunde", classIds: ["1a"], hours: 2 }],
    slots: [{ examId: "e1", momentId: "m1" }],
    rooms: [{ momentId: "m1", classId: "1a", roomId: "r1" }],
  } as ExamPlan;
  const day = classDay(data, placements, MONDAY, emptyDay(), { ...none, exams }, "1a");
  assert.deepEqual(
    day.items.map((i) => [i.kind, i.start, i.end, i.title, i.detail]),
    [
      ["examen", "8.30", "11.15", "Examen Wiskunde", "A101"],
      ["einde", "11.15", null, "Naar huis", ""],
    ],
  );
});

test("geen school: vakantie, weekend, of een klas zonder les", () => {
  const holiday = { ...data, grid: { ...data.grid, holidays: [{ name: "Krokusvakantie", start: "2027-02-27", end: "2027-03-07" }] } } as SchoolData;
  assert.equal(classDay(holiday, placements, MONDAY, emptyDay(), none, "1a").reason, "Geen school: Krokusvakantie.");
  assert.equal(classDay(data, placements, "2027-03-06", emptyDay(), none, "1a").schoolDay, false);
  assert.equal(classDay(data, placements, "2027-03-02", emptyDay(), none, "1a").reason, "Deze klas heeft vandaag geen les.");
});

test("het weekrooster van een klas met pictogrammen", () => {
  const week = classWeek(data, placements, "1b", null, { Koken: "winkel" });
  assert.deepEqual(week[0][1], [{ subject: "Koken", picto: "winkel", text: undefined, teacher: "Meester Bert", room: "Keuken" }]);
  assert.equal(week[0][0].length, 0);
});

test("pictogrammen: automatisch uit de naam van het vak, of de keuze van de school", () => {
  assert.equal(autoPicto("LO").key, "sport");
  assert.equal(autoPicto("Lichamelijke opvoeding").key, "sport");
  assert.equal(autoPicto("Zwemmen").key, "zwemmen");
  assert.deepEqual(autoPicto("Engels"), { key: "vreemde-taal", text: "EN" });
  assert.equal(autoPicto("Nederlands").key, "taal");
  assert.equal(autoPicto("Aardrijkskunde").key, "wereld");
  assert.equal(autoPicto("Natuurwetenschappen").key, "natuur");
  assert.equal(autoPicto("Godsdienst").key, "levensbeschouwing");
  assert.equal(autoPicto("Grootkeuken").key, "koken");
  assert.equal(autoPicto("Houtbewerking").key, "techniek");
  assert.equal(autoPicto("Sova").key, "gesprek");
  assert.equal(autoPicto("Iets onbekends").key, "les");
  assert.deepEqual(pictoFor("Frans", { Frans: "gesprek" }), { key: "gesprek", text: undefined });
  assert.deepEqual(pictoFor("Frans", { Frans: "vreemde-taal" }), { key: "vreemde-taal", text: "FR" });
  for (const key of subjectPictoKeys) assert.ok(pictos[key].paths.length > 0 && pictos[key].label);
});

test("de keuze van pictogrammen: alleen bestaande vakken en alleen wat anders is dan automatisch", () => {
  assert.deepEqual(cleanPictoChoices(["Wiskunde", "Koken"], { Wiskunde: "rekenen", Koken: "winkel", Onbekend: "taal" }), { ok: true, value: { Koken: "winkel" } });
  assert.equal(cleanPictoChoices(["Wiskunde"], { Wiskunde: "naar-huis" }).ok, false);
  assert.equal(cleanPictoChoices(["Wiskunde"], "rommel").ok, false);
});
