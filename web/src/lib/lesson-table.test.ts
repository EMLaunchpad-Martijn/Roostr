import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assignOpenLessons,
  classHours,
  copyClassTable,
  copyToClasses,
  ordinal,
  sameYearClasses,
  yearOf,
  openPeriods,
  renameSubject,
  setCellHelper,
  setCellHours,
  setCellTeacher,
  splitNames,
  subjectTeachers,
  tableCell,
  tableSubjects,
  teacherHours,
  teacherLoads,
  usualHours,
} from "./lesson-table";
import { schoolDataSchema, type SchoolData } from "./school-schema";
import { clearSchoolData, parseStaffRole, removeTeacher, roomsForClasses, withoutTeacher } from "./school-edit";
import type { Lesson } from "./types";

const lesson = (id: string, subject: string, teacher: string | null, classIds: string[], hours: number, more: Partial<Lesson> = {}): Lesson => ({
  id,
  subject,
  teacher_ids: teacher ? [teacher] : [],
  class_ids: classIds,
  hours,
  room_type: "klas",
  ...more,
});

const school = (lessons: Lesson[] = []): SchoolData => ({
  grid: { days: ["Ma", "Di", "Wo", "Do", "Vr"], periods: ["1", "2", "3", "4", "5", "6", "7", "8"], closed: [4, 5, 6, 7].map((period) => ({ day: 2, period })) },
  teachers: [
    { id: "peeters", name: "Mevr. Peeters", unavailable: [], wishes: [] },
    { id: "janssens", name: "Dhr. Janssens", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 20 },
    { id: "1b", name: "1B", size: 22 },
  ],
  rooms: [{ id: "k1", name: "K1", type: "klas", capacity: 30 }],
  lessons,
});

test("de vakken staan in de volgorde waarin ze voorkomen, elk één keer", () => {
  const data = school([lesson("a", "Wiskunde", "peeters", ["1a"], 4), lesson("b", "Nederlands", "janssens", ["1a"], 5), lesson("c", " wiskunde ", "peeters", ["1b"], 4)]);
  assert.deepEqual(tableSubjects(data), ["Wiskunde", "Nederlands"]);
  assert.deepEqual(tableSubjects(data, ["Frans", "NEDERLANDS", " "]), ["Wiskunde", "Nederlands", "Frans"]);
});

test("uren typen in een leeg vak maakt een lesopdracht zonder leerkracht, die je daarna kiest", () => {
  let data = setCellHours(school(), "Wiskunde", "1a", 4);
  assert.equal(data.lessons.length, 1);
  assert.deepEqual(
    { ...data.lessons[0], id: "" },
    { id: "", subject: "Wiskunde", teacher_ids: [], class_ids: ["1a"], hours: 4, room_type: "klas" },
  );
  assert.equal(withoutTeacher(data).length, 1);
  // Zonder leerkracht blijven de gegevens geldig: bewaren kan.
  assert.equal(schoolDataSchema.safeParse(data).success, true);

  data = setCellTeacher(data, "Wiskunde", "1a", "peeters");
  assert.deepEqual(data.lessons[0].teacher_ids, ["peeters"]);
  assert.equal(withoutTeacher(data).length, 0);
  data = setCellHours(data, "wiskunde", "1a", 5);
  assert.deepEqual([data.lessons.length, data.lessons[0].hours, data.lessons[0].teacher_ids[0]], [1, 5, "peeters"]);
  data = setCellTeacher(data, "Wiskunde", "1a", null);
  assert.deepEqual(data.lessons[0].teacher_ids, []);
  // Nul uren haalt de lesopdracht weg.
  assert.equal(setCellHours(data, "Wiskunde", "1a", 0).lessons.length, 0);
});

test("een leerkracht kiezen in een leeg vak maakt de les met de gebruikelijke uren", () => {
  const data = school([lesson("a", "Wiskunde", "peeters", ["1a"], 4)]);
  assert.equal(usualHours(data, "Wiskunde"), 4);
  assert.equal(usualHours(data, "Frans"), null);
  const next = setCellTeacher(data, "Wiskunde", "1b", "janssens", usualHours(data, "Wiskunde") ?? 1);
  assert.deepEqual(next.lessons.map((l) => [l.class_ids[0], l.teacher_ids[0], l.hours]), [["1a", "peeters", 4], ["1b", "janssens", 4]]);
  // Een onbekende leerkracht of klas verandert niets; "geen leerkracht" in een leeg vak ook niet.
  assert.equal(setCellTeacher(data, "Wiskunde", "1b", "niemand"), data);
  assert.equal(setCellTeacher(data, "Wiskunde", "1b", null), data);
  assert.equal(setCellHours(data, "Wiskunde", "1z", 3), data);
  assert.equal(setCellHours(data, "  ", "1b", 3), data);
});

test("een nieuwe klas neemt lokaal, blokken en maximum over van een klas die het vak al heeft", () => {
  const data = school([lesson("a", "LO", "peeters", ["1a"], 2, { room_type: "sport", double_periods: 1, max_per_day: 2, room_ids: ["k1"] })]);
  const [, added] = setCellHours(data, "lo", "1b", 2).lessons;
  assert.deepEqual(
    [added.subject, added.room_type, added.double_periods, added.max_per_day, added.room_ids, added.teacher_ids],
    ["LO", "sport", 1, 2, ["k1"], []],
  );
  // Eén lesuur: daar past geen blokuur in.
  assert.equal(setCellHours(data, "LO", "1b", 1).lessons[1].double_periods, undefined);
  // Minder uren in een bestaande les: de blokken krimpen mee.
  assert.equal(setCellHours(data, "LO", "1a", 1).lessons[0].double_periods, 0);
});

test("vakken met twee klassen, een cluster, een week of meer lessen pas je in de lijst aan", () => {
  const data = school([
    lesson("a", "LO", "peeters", ["1a", "1b"], 2),
    lesson("b", "Latijn", "peeters", ["1a"], 5, { cluster: "keuze" }),
    lesson("c", "Techniek", "janssens", ["1a"], 2, { week: "A" }),
    lesson("d", "Frans", "janssens", ["1a"], 2),
    lesson("e", "Frans", "peeters", ["1a"], 1),
    lesson("f", "Muziek", "janssens", ["1a"], 1, { teacher_ids: ["janssens", "peeters", "derde"] }),
  ]);
  const notes = ["LO", "Latijn", "Techniek", "Frans", "Muziek"].map((s) => {
    const cell = tableCell(data, s, "1a");
    return [cell.editable, cell.hours, cell.note];
  });
  assert.deepEqual(notes, [
    [false, 2, "samen met een andere klas"],
    [false, 5, "cluster keuze"],
    [false, 2, "alleen in week A"],
    [false, 3, "2 lesopdrachten"],
    [false, 1, "meer dan twee volwassenen"],
  ]);
  // Zulke vakken blijven zoals ze zijn.
  assert.equal(setCellHours(data, "LO", "1b", 4), data);
  assert.equal(setCellTeacher(data, "Latijn", "1a", "janssens"), data);
});

test("de vakken van een klas overnemen, met of zonder leerkrachten", () => {
  const data = school([
    lesson("a", "Wiskunde", "peeters", ["1a"], 4),
    lesson("b", "Nederlands", "janssens", ["1a"], 5),
    lesson("c", "LO", "peeters", ["1a", "1b"], 2),
    lesson("d", "Nederlands", null, ["1b"], 4),
  ]);
  const hoursOnly = copyClassTable(data, "1a", "1b", false);
  assert.equal(hoursOnly.copied, 1, "Nederlands had 1B al, LO volgen ze samen");
  assert.deepEqual(
    hoursOnly.data.lessons.filter((l) => l.class_ids[0] === "1b").map((l) => [l.subject, l.hours, l.teacher_ids]),
    [["Nederlands", 4, []], ["Wiskunde", 4, []]],
  );
  const withTeachers = copyClassTable(data, "1a", "1b", true);
  assert.deepEqual(withTeachers.data.lessons.at(-1)?.teacher_ids, ["peeters"]);
  assert.notEqual(withTeachers.data.lessons.at(-1)?.id, "a");
  // Nog eens overnemen verandert niets meer.
  assert.deepEqual(copyClassTable(withTeachers.data, "1a", "1b", true), { data: withTeachers.data, copied: 0 });
  assert.equal(copyClassTable(data, "1a", "1a").copied, 0);
});

test("een vak hernoemen past alle lesopdrachten aan", () => {
  const data = school([lesson("a", "Wisk", "peeters", ["1a"], 4), lesson("b", "wisk", "peeters", ["1b"], 4), lesson("c", "Frans", "janssens", ["1a"], 3)]);
  assert.deepEqual(renameSubject(data, "Wisk", " Wiskunde ").lessons.map((l) => l.subject), ["Wiskunde", "Wiskunde", "Frans"]);
  assert.equal(renameSubject(data, "Wisk", "  "), data);
});

test("lesuren per klas en per leerkracht, en hoeveel lesuren de week telt", () => {
  const data = school([
    lesson("a", "Wiskunde", "peeters", ["1a"], 4),
    lesson("b", "Latijn", "peeters", ["1a"], 5, { cluster: "keuze" }),
    lesson("c", "STEM", "janssens", ["1a"], 5, { cluster: "keuze" }),
    lesson("d", "Techniek", "janssens", ["1b"], 2, { week: "A" }),
    lesson("e", "ICT", "janssens", ["1b"], 1, { week: "B" }),
    lesson("f", "Frans", null, ["1b"], 3),
  ]);
  // Latijn en STEM staan tegelijk: voor de klas tellen ze één keer. Week A is de drukste voor 1B.
  assert.deepEqual([...classHours(data)], [["1a", 9], ["1b", 5]]);
  assert.deepEqual([...teacherHours(data)], [["peeters", 9], ["janssens", 7]]);
  assert.equal(openPeriods(data.grid), 36);
  assert.deepEqual(subjectTeachers(data, "latijn"), ["peeters"]);
});

test("een leerkracht verwijderen laat de lesopdrachten staan zonder leerkracht", () => {
  const data = school([lesson("a", "Wiskunde", "peeters", ["1a"], 4), lesson("b", "Muziek", "janssens", ["1a"], 1, { teacher_ids: ["janssens", "peeters"] })]);
  const next = removeTeacher(data, "peeters");
  assert.deepEqual(next.lessons.map((l) => l.teacher_ids), [[], ["janssens"]]);
  assert.deepEqual(withoutTeacher(next).map((l) => l.id), ["a"]);
});

test("namen splitsen: komma's, puntkomma's, lijnen en tabs", () => {
  assert.deepEqual(splitNames("1A, 1B;1C\n2A\t2B,, 1a ,"), ["1A", "1B", "1C", "2A", "2B"]);
  assert.deepEqual(splitNames("Mevr.   Peeters\r\nDhr. Janssens"), ["Mevr. Peeters", "Dhr. Janssens"]);
  assert.deepEqual(splitNames("  "), []);
});

test("elke klas een eigen klaslokaal: genoeg plaatsen, en wie al een lokaal heeft blijft zo", () => {
  const data = school();
  data.classes[1].size = 34;
  const first = roomsForClasses(data);
  assert.equal(first.added, 2);
  assert.deepEqual(first.data.rooms.slice(1).map((r) => [r.name, r.type, r.capacity]), [["Lokaal 1A", "klas", 30], ["Lokaal 1B", "klas", 34]]);
  assert.deepEqual(first.data.classes.map((c) => c.home_room_id), first.data.rooms.slice(1).map((r) => r.id));
  assert.deepEqual(roomsForClasses(first.data), { data: first.data, added: 0 });
  assert.equal(schoolDataSchema.safeParse(first.data).success, true);
});

test("lesuren tegenover de opdracht: te veel, te weinig, juist, of geen opdracht", () => {
  const data = school([lesson("a", "Wiskunde", "peeters", ["1a"], 4), lesson("b", "Wiskunde", "peeters", ["1b"], 4), lesson("c", "Frans", "janssens", ["1a"], 3)]);
  const states = (peeters: number | null, janssens: number | null) => {
    data.teachers[0].target_hours = peeters;
    data.teachers[1].target_hours = janssens;
    return teacherLoads(data).map((l) => [l.hours, l.target, l.state]);
  };
  assert.deepEqual(states(null, null), [[8, null, null], [3, null, null]]);
  assert.deepEqual(states(6, 20), [[8, 6, "over"], [3, 20, "under"]]);
  assert.deepEqual(states(8, 3), [[8, 8, "ok"], [3, 3, "ok"]]);
  assert.equal(schoolDataSchema.safeParse(data).success, true);
});

test("alle gegevens wissen houdt de dagindeling en de voorkeuren", () => {
  const data = { ...school([lesson("a", "Wiskunde", "peeters", ["1a"], 4)]), weights: { class_gap: 5 } };
  const empty = clearSchoolData(data);
  assert.deepEqual([empty.lessons.length, empty.teachers.length, empty.classes.length, empty.rooms.length], [0, 0, 0, 0]);
  assert.equal(empty.grid, data.grid);
  assert.deepEqual(empty.weights, { class_gap: 5 });
  assert.equal(schoolDataSchema.safeParse(empty).success, true);
});

test("het leerjaar komt uit de naam van de klas", () => {
  assert.equal(yearOf("1A"), "1");
  assert.equal(yearOf(" 3STEM-b"), "3");
  assert.equal(yearOf("12 Latijn"), "12");
  assert.equal(yearOf("OKAN"), null);
  assert.deepEqual(["1", "2", "8", "20"].map(ordinal), ["1ste", "2de", "8ste", "20ste"]);
  const classes = [
    { id: "1a", name: "1A", size: 20 },
    { id: "2a", name: "2A", size: 20 },
    { id: "1b", name: "1B", size: 20 },
    { id: "okan", name: "OKAN", size: 10 },
  ];
  assert.deepEqual(sameYearClasses(classes, "1a").map((c) => c.id), ["1b"]);
  assert.deepEqual(sameYearClasses(classes, "okan"), []);
});

test("de lesuren van één klas gaan in één keer naar de andere klassen van het jaar", () => {
  const data = {
    ...school([lesson("a", "Wiskunde", "peeters", ["1a"], 5), lesson("b", "Frans", "janssens", ["1a"], 4), lesson("c", "Frans", null, ["1b"], 3)]),
  };
  data.classes = [...data.classes, { id: "1c", name: "1C", size: 18 }];
  const result = copyToClasses(data, "1a", sameYearClasses(data.classes, "1a").map((c) => c.id));
  assert.equal(result.copied, 3);
  assert.deepEqual(result.classes, ["1b", "1c"]);
  // 1B had al Frans: dat blijft 3 lesuren; Wiskunde komt erbij, zonder leerkracht.
  assert.equal(tableCell(result.data, "Frans", "1b").hours, 3);
  assert.equal(tableCell(result.data, "Wiskunde", "1b").hours, 5);
  assert.deepEqual(tableCell(result.data, "Wiskunde", "1c").own?.teacher_ids, []);
  assert.equal(copyToClasses(result.data, "1a", ["1b", "1c"]).copied, 0);
});

test("een begeleider staat als tweede volwassene bij een les, naast de leerkracht", () => {
  let data = school([lesson("a", "Atelier", "peeters", ["1a"], 4)]);
  data.teachers.push({ id: "els", name: "Els (begeleider)", role: "begeleider", unavailable: [], wishes: [] });
  data = setCellHelper(data, "Atelier", "1a", "els");
  assert.deepEqual(data.lessons[0].teacher_ids, ["peeters", "els"]);
  // De les blijft gewoon aan te passen in de tabel.
  assert.equal(tableCell(data, "Atelier", "1a").editable, true);
  // Een andere leerkracht kiezen laat de begeleider staan; geen leerkracht haalt alles weg.
  data = setCellTeacher(data, "Atelier", "1a", "janssens");
  assert.deepEqual(data.lessons[0].teacher_ids, ["janssens", "els"]);
  assert.deepEqual(setCellTeacher(data, "Atelier", "1a", null).lessons[0].teacher_ids, []);
  // De begeleider kan niet dezelfde zijn als de leerkracht, en wegnemen kan.
  assert.equal(setCellHelper(data, "Atelier", "1a", "janssens"), data);
  assert.deepEqual(setCellHelper(data, "Atelier", "1a", null).lessons[0].teacher_ids, ["janssens"]);
  // De uren van de begeleider tellen mee in haar opdracht.
  assert.equal(teacherHours(data).get("els"), 4);
  assert.ok(schoolDataSchema.safeParse(data).success);
});

test("de functie van een personeelslid wordt herkend in Excel", () => {
  assert.deepEqual(
    ["Opvoeder", "begeleider", "Kinesitherapeut", "logopedist", "Leerkracht", ""].map(parseStaffRole),
    ["begeleider", "begeleider", "therapeut", "therapeut", null, null],
  );
});

test("een klastitularis krijgt in één keer alle vakken zonder leerkracht van haar klas", () => {
  const data = school([
    lesson("a", "Nederlands", null, ["1a"], 5),
    lesson("b", "Rekenen", null, ["1a"], 4),
    lesson("c", "LO", "janssens", ["1a"], 2),
    lesson("d", "Nederlands", null, ["1b"], 5),
    lesson("e", "Project", null, ["1a", "1b"], 2),
  ]);
  const { data: next, assigned } = assignOpenLessons(data, "1a", "peeters");
  assert.equal(assigned, 2);
  const teacherOf = (id: string) => next.lessons.find((l) => l.id === id)!.teacher_ids;
  assert.deepEqual([teacherOf("a"), teacherOf("b"), teacherOf("c"), teacherOf("d"), teacherOf("e")], [["peeters"], ["peeters"], ["janssens"], [], []]);
  assert.equal(assignOpenLessons(next, "1a", "peeters").assigned, 0);
  assert.equal(assignOpenLessons(data, "1a", "onbekend").assigned, 0);
});

test("vakken om mee te beginnen: geen dubbels, korte namen", async () => {
  const { subjectPresets } = await import("./lesson-table");
  for (const p of subjectPresets) {
    assert.equal(new Set(p.subjects.map((s) => s.toLowerCase())).size, p.subjects.length, p.key);
    assert.ok(p.subjects.every((s) => s.length > 0 && s.length <= 80));
  }
  assert.deepEqual(subjectPresets.map((p) => p.key), ["secundair", "ov3", "ov12"]);
});
