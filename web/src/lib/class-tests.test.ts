import assert from "node:assert/strict";
import { test } from "node:test";
import { classesOf, cleanLimits, freePeriodOn, cleanTestInput, limitProblems, mondayOfIso, subjectsFor, testsOf, testText, type ClassTest } from "./class-tests";
import { myDay } from "./my-day";
import type { SchoolData } from "./school-schema";

const data = {
  teachers: [
    { id: "an", name: "An" },
    { id: "cas", name: "Cas" },
  ],
  classes: [
    { id: "1a", name: "1A" },
    { id: "1b", name: "1B" },
  ],
  lessons: [
    { id: "wi", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"] },
    { id: "fr", subject: "Frans", teacher_ids: ["cas"], class_ids: ["1a", "1b"] },
  ],
  grid: { periods: ["8.25", "9.15", "10.20"] },
} as unknown as SchoolData;

const toets = (id: string, date: string, classIds = ["1a"], kind: ClassTest["kind"] = "toets"): ClassTest => ({
  id,
  date,
  period: null,
  classIds,
  subject: "Frans",
  kind,
  title: "",
  teacherId: "cas",
});

test("cleanTestInput keurt een gewone toets goed en weigert wat niet klopt", () => {
  const ok = cleanTestInput(data, { date: "2027-01-05", classIds: ["1a", "1a"], period: "1", subject: " Wiskunde ", kind: "toets", title: " breuken ", teacherId: "an" });
  assert.deepEqual(ok, { ok: true, value: { date: "2027-01-05", period: 1, classIds: ["1a"], subject: "Wiskunde", kind: "toets", title: "breuken", teacherId: "an" } });
  assert.equal(cleanTestInput(data, { date: "2027-01-05", classIds: ["1a"], period: "", subject: "Wiskunde", kind: "taak" }).ok, true);
  assert.equal(cleanTestInput(data, { date: "morgen", classIds: ["1a"], subject: "Wiskunde", kind: "toets" }).ok, false);
  assert.equal(cleanTestInput(data, { date: "2027-01-05", classIds: ["9z"], subject: "Wiskunde", kind: "toets" }).ok, false);
  assert.equal(cleanTestInput(data, { date: "2027-01-05", classIds: ["1a"], period: 3, subject: "Wiskunde", kind: "toets" }).ok, false);
  assert.equal(cleanTestInput(data, { date: "2027-01-05", classIds: ["1a"], subject: "  ", kind: "toets" }).ok, false);
  assert.equal(cleanTestInput(data, { date: "2027-01-05", classIds: ["1a"], subject: "Wiskunde", kind: "examen" }).ok, false);
  assert.equal(cleanTestInput(data, { date: "2027-01-05", classIds: ["1a"], subject: "Wiskunde", kind: "toets", title: "x".repeat(81) }).ok, false);
});

test("cleanLimits aanvaardt geen grens of een getal binnen de grenzen", () => {
  assert.deepEqual(cleanLimits({ perDay: "2", perWeek: "" }), { ok: true, value: { perDay: 2, perWeek: null, freePeriods: [] } });
  assert.deepEqual(cleanLimits({ perDay: null, perWeek: 5 }), { ok: true, value: { perDay: null, perWeek: 5, freePeriods: [] } });
  assert.equal(cleanLimits({ perDay: 0 }).ok, false);
  assert.equal(cleanLimits({ perDay: 7 }).ok, false);
  assert.equal(cleanLimits({ perWeek: 21 }).ok, false);
  assert.equal(cleanLimits({ perDay: 1.5 }).ok, false);
});

test("mondayOfIso geeft de maandag van de week", () => {
  assert.equal(mondayOfIso("2027-01-04"), "2027-01-04");
  assert.equal(mondayOfIso("2027-01-08"), "2027-01-04");
  assert.equal(mondayOfIso("2027-01-10"), "2027-01-04");
});

test("limitProblems telt alleen toetsen, per klas, per dag en per week", () => {
  const existing = [toets("t1", "2027-01-05"), toets("t2", "2027-01-05"), toets("t3", "2027-01-05", ["1a"], "taak"), toets("t4", "2027-01-06", ["1b"])];
  const input = { ...toets("x", "2027-01-05", ["1a", "1b"]) };
  const limits = { perDay: 2, perWeek: null, freePeriods: [] };
  assert.deepEqual(limitProblems(data, existing, input, limits), ["1A heeft op 5 januari al 2 toetsen (hoogstens 2 per dag)."]);
  // Een taak mag altijd.
  assert.deepEqual(limitProblems(data, existing, { ...input, kind: "taak" }, limits), []);
  // Zonder grens per dag, wel per week (de toets van 1B op woensdag telt voor die week).
  assert.deepEqual(limitProblems(data, existing, input, { perDay: null, perWeek: 1, freePeriods: [] }), [
    "1A heeft die week al 2 toetsen (hoogstens 1 per week).",
    "1B heeft die week al 1 toets (hoogstens 1 per week).",
  ]);
  // Een week later telt niet mee.
  assert.deepEqual(limitProblems(data, existing, { ...input, date: "2027-01-12" }, { perDay: 2, perWeek: 2, freePeriods: [] }), []);
});

test("testsOf sorteert op lesuur, zonder lesuur achteraan; testText leest goed", () => {
  const list = [{ ...toets("a", "2027-01-05"), period: null }, { ...toets("b", "2027-01-05"), period: 2, subject: "Wiskunde" }, { ...toets("c", "2027-01-05", ["1b"]), period: 0 }];
  assert.deepEqual(testsOf(list, "1a", "2027-01-05").map((t) => t.id), ["b", "a"]);
  assert.equal(testText({ kind: "toets", subject: "Wiskunde", title: "breuken", period: 2 }), "Toets Wiskunde: breuken (3de lesuur)");
  assert.equal(testText({ kind: "taak", subject: "Frans", title: "", period: null }), "Taak Frans");
});

test("subjectsFor en classesOf volgen de lessen", () => {
  assert.deepEqual(subjectsFor(data, "1a", "an"), ["Wiskunde"]);
  assert.deepEqual(subjectsFor(data, "1a", null), ["Frans", "Wiskunde"]);
  assert.deepEqual(classesOf(data, "cas"), ["1a", "1b"]);
  assert.deepEqual(classesOf(data, "an"), ["1a"]);
});

test("myDay toont de eigen toetsen van die dag", () => {
  const school = {
    ...data,
    rooms: [],
    grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8.25", "9.15", "10.20"], closed: [], holidays: [] },
  } as unknown as SchoolData;
  const tests = [
    { ...toets("t1", "2027-01-05"), period: 1, title: "werkwoorden" },
    { ...toets("t2", "2027-01-05"), teacherId: "an", subject: "Wiskunde" },
    toets("t3", "2027-01-06"),
  ];
  const day = myDay(school, [], "cas", "2027-01-05", { day: { absences: [], substitutions: [] }, duties: null, care: null, bookings: [], tests });
  const entries = day.entries.filter((e) => e.kind === "toets");
  assert.deepEqual(
    entries.map((e) => [e.title, e.when, e.note]),
    [["Toets Frans 1A", "2de lesuur", "werkwoorden"]],
  );
});

test("toetsvrije periodes: gecontroleerd, gesorteerd, en daar kan geen toets", () => {
  const clean = cleanLimits({
    perDay: 2,
    freePeriods: [
      { name: " Week voor de examens ", start: "2027-06-07", end: "2027-06-11" },
      { name: "Sportdag", start: "2027-04-20", end: "" },
    ],
  });
  assert.deepEqual(clean, {
    ok: true,
    value: {
      perDay: 2,
      perWeek: null,
      freePeriods: [
        { name: "Sportdag", start: "2027-04-20", end: "2027-04-20" },
        { name: "Week voor de examens", start: "2027-06-07", end: "2027-06-11" },
      ],
    },
  });
  assert.equal(cleanLimits({ freePeriods: [{ name: "", start: "2027-06-07", end: "2027-06-11" }] }).ok, false);
  assert.equal(cleanLimits({ freePeriods: [{ name: "X", start: "2027-06-11", end: "2027-06-07" }] }).ok, false);
  assert.equal(cleanLimits({ freePeriods: [{ name: "X", start: "", end: "" }] }).ok, false);
  assert.ok(clean.ok);
  const limits = clean.value;
  assert.equal(freePeriodOn(limits, "2027-06-09")?.name, "Week voor de examens");
  assert.equal(freePeriodOn(limits, "2027-06-12"), null);
  assert.deepEqual(limitProblems(data, [], toets("x", "2027-06-09"), limits), ["Van 7 juni tot 11 juni is het toetsvrij (Week voor de examens). Een taak kan wel."]);
  assert.deepEqual(limitProblems(data, [], toets("x", "2027-04-20"), limits), ["Op 20 april is het toetsvrij (Sportdag). Een taak kan wel."]);
  assert.deepEqual(limitProblems(data, [], toets("x", "2027-06-09", ["1a"], "taak"), limits), []);
});
