import { emptyCouncilPlan } from "./councils";
import { emptyExamPlan } from "./exams";
import { emptyParentEvening } from "./parent-evening";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { CarePlan } from "./care";
import type { DutyPlan } from "./duties";
import { classToday, daySummary, myDay, type MyDayInput } from "./my-day";
import type { SchoolData } from "./school-schema";
import { emptyDay } from "./substitutions";
import type { Lesson, Placement } from "./types";

const lesson = (id: string, subject: string, teacher_ids: string[], class_ids: string[]): Lesson => ({
  id,
  subject,
  teacher_ids,
  class_ids,
  hours: 1,
  room_type: "klas",
});

// Maandag 2027-03-01; voormiddag = lesuren 0-3, namiddag 4-6.
const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8:25", "9:15", "10:20", "11:10", "13:00", "13:50", "14:40"], closed: [], breaks_after: [1], lunch_after: 3, holidays: [] },
  teachers: ["an", "bert", "chris"].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), unavailable: [], wishes: [] })),
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 8, unavailable: [] },
  ],
  rooms: [
    { id: "r1", name: "Lokaal 1", capacity: 20, type: "klas" },
    { id: "lab", name: "Labo", capacity: 20, type: "labo" },
  ],
  lessons: [lesson("wisk1a", "Wiskunde", ["an"], ["1a"]), lesson("wisk1b", "Wiskunde", ["bert"], ["1b"]), lesson("ned1b", "Nederlands", ["an"], ["1b"])],
} as unknown as SchoolData;

const monday = "2027-03-01";
const placements: Placement[] = [
  { lesson_id: "wisk1a", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "wisk1b", day: 0, period: 1, room_id: "r1" },
  { lesson_id: "ned1b", day: 0, period: 2, room_id: "r1" },
];
const plain = (extra: Partial<MyDayInput> = {}): MyDayInput => ({ day: emptyDay(), duties: null, care: null, bookings: [], ...extra });

test("een gewone dag: de eigen lessen in volgorde, met lokaal en uur", () => {
  const day = myDay(data, placements, "an", monday, plain());
  assert.equal(day.closed, null);
  assert.deepEqual(
    day.entries.map((e) => [e.title, e.place, e.when, e.status]),
    [
      ["Wiskunde 1A", "Lokaal 1", "1ste lesuur, 8:25", "gewoon"],
      ["Nederlands 1B", "Lokaal 1", "3de lesuur, 10:20", "gewoon"],
    ],
  );
  assert.equal(daySummary(day), "2 lessen.");
});

test("weekend en vakantie: geen les, met de naam van de vrije dag", () => {
  assert.match(myDay(data, placements, "an", "2027-03-06", plain()).closed ?? "", /geen les/);
  const free = { ...data, grid: { ...data.grid, holidays: [{ name: "Krokusvakantie", start: monday, end: "2027-03-05" }] } } as SchoolData;
  assert.equal(myDay(free, placements, "an", monday, plain()).closed, "Krokusvakantie: geen les.");
});

test("afwezig: eigen lessen vallen weg met wie overneemt; de vervanger ziet de les erbij", () => {
  const day = {
    absences: [{ teacherId: "an", part: null, note: "" }],
    substitutions: [{ lessonId: "wisk1a", period: 0, kind: "vervanger" as const, substituteId: "bert", note: "taak 4" }],
    duties: [],
  };
  const an = myDay(data, placements, "an", monday, plain({ day }));
  assert.equal(an.absence?.teacherId, "an");
  assert.deepEqual(
    an.entries.map((e) => [e.title, e.status, e.note]),
    [
      ["Wiskunde 1A", "vervalt", "Je bent afwezig gemeld. Vervangen door Bert."],
      ["Nederlands 1B", "vervalt", "Je bent afwezig gemeld. Nog niet geregeld."],
    ],
  );
  const bert = myDay(data, placements, "bert", monday, plain({ day }));
  assert.deepEqual(
    bert.entries.map((e) => [e.kind, e.title, e.status, e.note]),
    [
      ["overname", "Wiskunde 1A", "erbij", "Vervanger voor An: taak 4."],
      ["les", "Wiskunde 1B", "gewoon", ""],
    ],
  );
  assert.equal(daySummary(bert), "2 lessen, waarvan 1 overname.");
});

test("een klas op uitstap: die les valt weg met de naam van de uitstap", () => {
  const trip = { ...data, grid: { ...data.grid, holidays: [{ name: "Uitstap", start: monday, end: monday, class_ids: ["1b"] }] } } as SchoolData;
  const day = myDay(trip, placements, "an", monday, plain());
  assert.deepEqual(
    day.entries.map((e) => [e.title, e.status, e.note]),
    [
      ["Wiskunde 1A", "gewoon", ""],
      ["Nederlands 1B", "vervalt", "De klas is niet op school (Uitstap)."],
    ],
  );
  assert.equal(daySummary(day), "1 les, 1 onderdeel valt weg.");
});

test("toezichten, begeleiding en reservaties staan op hun plaats in de dag", () => {
  const duties: DutyPlan = {
    posts: [{ id: "spel", name: "speelplaats", needed: 1, breaks: [] } as unknown as DutyPlan["posts"][number]],
    assignments: [
      { day: 0, after: 1, postId: "spel", teacherIds: ["an"] },
      { day: 1, after: 1, postId: "spel", teacherIds: ["an"] },
    ],
  };
  const care: CarePlan = {
    items: [{ id: "k1", staffId: "an", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }],
    slots: [{ itemId: "k1", day: 0, period: 3 }],
  };
  const bookings = [{ id: "b1", date: monday, roomId: "lab", period: 4, userId: "u", userName: "An", note: "Proef" }];
  const day = myDay(data, placements, "an", monday, plain({ duties, care, bookings }));
  assert.deepEqual(
    day.entries.map((e) => [e.kind, e.title, e.when]),
    [
      ["les", "Wiskunde 1A", "1ste lesuur, 8:25"],
      ["toezicht", "Toezicht speelplaats", day.entries[1].when],
      ["les", "Nederlands 1B", "3de lesuur, 10:20"],
      ["begeleiding", "Begeleiding J.D.", "4de lesuur, 11:10"],
      ["reservatie", "Labo gereserveerd", "5de lesuur, 13:00"],
    ],
  );
  assert.match(day.entries[1].when, /pauze/i);
});

test("afwezig met toezicht en begeleiding: beide vallen weg, de overnemer ziet het toezicht erbij", () => {
  const duties: DutyPlan = {
    posts: [{ id: "spel", name: "speelplaats", needed: 1, breaks: [] } as unknown as DutyPlan["posts"][number]],
    assignments: [{ day: 0, after: 1, postId: "spel", teacherIds: ["an"] }],
  };
  const care: CarePlan = {
    items: [{ id: "k1", staffId: "an", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }],
    slots: [{ itemId: "k1", day: 0, period: 3 }],
  };
  const day = { absences: [{ teacherId: "an", part: null, note: "" }], substitutions: [], duties: [{ postId: "spel", after: 1, substituteId: "chris" }] };
  const an = myDay(data, placements, "an", monday, plain({ day, duties, care }));
  const duty = an.entries.find((e) => e.kind === "toezicht")!;
  assert.equal(duty.status, "vervalt");
  assert.match(duty.note, /Chris neemt over/);
  assert.equal(an.entries.find((e) => e.kind === "begeleiding")!.status, "vervalt");
  const chris = myDay(data, placements, "chris", monday, plain({ day, duties }));
  assert.deepEqual(
    chris.entries.map((e) => [e.kind, e.status, e.note]),
    [["toezicht", "erbij", "Je neemt over van An."]],
  );
});

test("een klassenraad staat na de lessen, met de collega's erbij", () => {
  const councils = {
    ...emptyCouncilPlan(),
    sessions: [{ id: "s", date: monday, start: "16:00", end: "17:00" }],
    slots: [
      { classId: "1b", sessionId: "s", index: 0 },
      { classId: "1a", sessionId: "s", index: 1 },
    ],
  };
  const day = myDay(data, placements, "an", monday, plain({ councils }));
  assert.deepEqual(
    day.entries.filter((e) => e.kind === "klassenraad").map((e) => [e.title, e.when, e.note]),
    [
      ["Klassenraad 1B", "16.00 tot 16.30", "Met 1 collega."],
      ["Klassenraad 1A", "16.30 tot 17.00", ""],
    ],
  );
  assert.equal(day.entries.at(-1)?.kind, "klassenraad", "na de laatste les");
  assert.equal(myDay(data, placements, "chris", monday, plain({ councils })).entries.length, 0);
});

test("oudercontact staat na de lessen, met het aantal gesprekken", () => {
  const parentEvening = {
    ...emptyParentEvening(),
    name: "Oudercontact maart",
    date: monday,
    start: "17:00",
    end: "19:00",
    families: [
      { id: "f1", label: "Lotte V.", classId: "1a", teacherIds: ["an"], prefer: null },
      { id: "f2", label: "Sem D.", classId: "1b", teacherIds: ["an", "bert"], prefer: null },
    ],
    meetings: [
      { familyId: "f1", teacherId: "an", index: 0 },
      { familyId: "f2", teacherId: "an", index: 2 },
      { familyId: "f2", teacherId: "bert", index: 1 },
    ],
  };
  const entry = myDay(data, placements, "an", monday, plain({ parentEvening })).entries.at(-1)!;
  assert.deepEqual([entry.kind, entry.title, entry.when, entry.note], ["oudercontact", "Oudercontact maart", "17.00 tot 17.30", "2 gesprekken."]);
  assert.equal(myDay(data, placements, "an", "2027-03-02", plain({ parentEvening })).entries.some((e) => e.kind === "oudercontact"), false);
});

test("een examen van het eigen vak staat in de voormiddag, voor de lessen", () => {
  const exams = {
    ...emptyExamPlan(),
    moments: [{ id: "m", date: monday, part: "voormiddag" as const }],
    exams: [{ id: "e", subject: "Wiskunde", classIds: ["1a"], hours: 4 }],
    slots: [{ examId: "e", momentId: "m" }],
  };
  const entries = myDay(data, placements, "an", monday, plain({ exams })).entries;
  assert.deepEqual([entries[0].kind, entries[0].title, entries[0].when], ["examen", "Examen Wiskunde 1A", "voormiddag"]);
  assert.equal(myDay(data, placements, "bert", monday, plain({ exams })).entries.some((e) => e.kind === "examen"), false, "Bert geeft geen wiskunde in 1A");
});

test("toezicht bij een examen staat erbij, met het vak", () => {
  const exams = {
    ...emptyExamPlan(),
    moments: [{ id: "m", date: monday, part: "voormiddag" as const }],
    exams: [{ id: "e", subject: "Wiskunde", classIds: ["1a"], hours: 4 }],
    slots: [{ examId: "e", momentId: "m" }],
    duties: [{ momentId: "m", classId: "1a", teacherId: "bert" }],
    rooms: [{ momentId: "m", classId: "1a", roomId: "lab" }],
  };
  const entry = myDay(data, placements, "bert", monday, plain({ exams })).entries[0];
  assert.deepEqual([entry.kind, entry.title, entry.status, entry.note, entry.place], ["examen", "Toezicht examen 1A", "erbij", "Wiskunde", "Labo"]);
  assert.equal(myDay(data, placements, "an", monday, plain({ exams })).entries[0].place, "Labo", "het examen zelf ook in het labo");
});

test("wie er in de eigen les niet is: een leerling bij begeleiding of op stage (alleen initialen)", () => {
  const care: CarePlan = {
    items: [
      { id: "k1", staffId: "chris", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] },
      { id: "k2", staffId: "chris", label: "K.L.", classIds: ["1b"], sessions: 1, avoid: [] },
    ],
    slots: [
      { itemId: "k1", day: 0, period: 0 },
      { itemId: "k2", day: 0, period: 0 },
    ],
  };
  const stages = {
    placements: [
      { id: "s1", label: "L.V.", classId: "1a", place: "Bakkerij", town: "Gent", start: "2027-02-01", end: "2027-03-31", weekdays: [0], mentorId: null, visits: 0, length: 1 },
      { id: "s2", label: "M.N.", classId: "1a", place: "Garage", town: "Gent", start: "2027-02-01", end: "2027-03-31", weekdays: [1], mentorId: null, visits: 0, length: 1 },
    ],
    visits: [],
  };
  const day = myDay(data, placements, "an", monday, plain({ care, stages }));
  // Wiskunde 1A: J.D. bij Chris, L.V. op stage (M.N. alleen op dinsdag; K.L. zit in 1B).
  assert.equal(day.entries[0].note, "Uit de klas: J.D. (bij Chris). Op stage: L.V.");
  assert.equal(day.entries[1].note, "");
  // Is Chris afwezig, dan gaat de begeleiding niet door en blijft J.D. in de klas.
  const away = myDay(data, placements, "an", monday, plain({ care, stages, day: { ...emptyDay(), absences: [{ teacherId: "chris", part: null, note: "" }] } }));
  assert.equal(away.entries[0].note, "Op stage: L.V.");
  // Niet in het agenda-abonnement.
  assert.equal(myDay(data, placements, "an", monday, plain({ care, stages, pupilsOut: false })).entries[0].note, "");
});

test("begeleiding in de klas: de leerling blijft in de les, de begeleider komt erbij", () => {
  const care: CarePlan = { items: [{ id: "k1", staffId: "chris", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [], inClass: true }], slots: [{ itemId: "k1", day: 0, period: 0 }] };
  assert.equal(myDay(data, placements, "an", monday, plain({ care })).entries[0].note, "Begeleiding in de klas: Chris.");
  const own = myDay(data, placements, "chris", monday, plain({ care })).entries.find((e) => e.kind === "begeleiding");
  assert.equal(own?.title, "Begeleiding J.D. in de klas");
});

test("een leerling die op dat lesuur elke week niet op school is, staat bij de les", () => {
  const care: CarePlan = { items: [], slots: [], away: [{ id: "a", label: "P.Q.", classId: "1a", slots: [{ day: 0, period: 0 }] }] };
  assert.equal(myDay(data, placements, "an", monday, plain({ care })).entries[0].note, "Niet op school: P.Q.");
  assert.equal(myDay(data, placements, "an", monday, plain({ care, pupilsOut: false })).entries[0].note, "");
});

test("de klastitularis ziet wie van de klas er vandaag niet is, de hele dag", () => {
  const care: CarePlan = {
    items: [
      { id: "k1", staffId: "chris", label: "J.D.", classIds: ["1a"], sessions: 2, avoid: [], pair: true },
      { id: "k2", staffId: "bert", label: "j.d", classIds: ["1a"], sessions: 1, avoid: [], inClass: true },
      { id: "k3", staffId: "chris", label: "K.L.", classIds: ["1b"], sessions: 1, avoid: [] },
      { id: "k4", staffId: "chris", label: "L.V.", classIds: ["1a"], sessions: 1, avoid: [] },
    ],
    slots: [
      { itemId: "k1", day: 0, period: 4 },
      { itemId: "k1", day: 0, period: 5 },
      { itemId: "k2", day: 0, period: 1 },
      { itemId: "k3", day: 0, period: 0 },
      { itemId: "k4", day: 0, period: 2 },
      { itemId: "k1", day: 1, period: 0 },
    ],
    away: [
      { id: "a", label: "P.Q.", classId: "1a", slots: [0, 1, 2, 3, 4, 5, 6].map((period) => ({ day: 0, period })) },
      { id: "b", label: "R.S.", classId: "1a", slots: [{ day: 0, period: 0 }, { day: 0, period: 1 }] },
    ],
  };
  const stages = {
    placements: [{ id: "s1", label: "L.V.", classId: "1a", place: "Bakkerij", town: "Gent", start: "2027-02-01", end: "2027-03-31", weekdays: [0], mentorId: null, visits: 0, length: 1 }],
    visits: [],
  };
  const input = { care, stages, absences: [] };
  assert.deepEqual(classToday(data, ["1a"], monday, input), [
    { label: "J.D.", classIds: ["1a"], classes: "1A", lines: ["Bij Chris uit de klas: 5de en 6de lesuur.", "Bij Bert in de klas: 2de lesuur."] },
    { label: "L.V.", classIds: ["1a"], classes: "1A", lines: ["Op stage bij Bakkerij in Gent."] },
    { label: "P.Q.", classIds: ["1a"], classes: "1A", lines: ["Niet op school, de hele dag."] },
    { label: "R.S.", classIds: ["1a"], classes: "1A", lines: ["Niet op school: 1ste en 2de lesuur."] },
  ]);
  // Chris afwezig: de begeleiding valt weg, en dat staat erbij.
  const chrisAway = classToday(data, ["1a"], monday, { ...input, absences: [{ teacherId: "chris", part: null, note: "" }] });
  assert.deepEqual(chrisAway[0].lines, ["Geen begeleiding bij Chris (5de en 6de lesuur): de begeleider is afwezig.", "Bij Bert in de klas: 2de lesuur."]);
  assert.deepEqual(classToday(data, [], monday, input), []);
  assert.deepEqual(classToday(data, ["1a"], "2027-03-06", input), [], "zaterdag");
});
