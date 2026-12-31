import assert from "node:assert/strict";
import { test } from "node:test";
import { applyLessonTable, lessonTableTemplate, lessonTableText, matchTeacher, parseLessonCell, parseLessonTable, presetForClasses } from "./lesson-table-paste";
import { tableCell } from "./lesson-table";
import { blankClass, blankTeacher } from "./school-edit";
import type { SchoolData } from "./school-schema";

const grid = { days: ["Ma"], periods: ["1"], closed: [] };

test("een cel: lesuren en eventueel wie het geeft", () => {
  assert.deepEqual(parseLessonCell("4"), { hours: 4, teacher: null });
  assert.deepEqual(parseLessonCell("4 Peeters"), { hours: 4, teacher: "Peeters" });
  assert.deepEqual(parseLessonCell("4u - PEE"), { hours: 4, teacher: "PEE" });
  assert.deepEqual(parseLessonCell("3 (Mevr. Maes)"), { hours: 3, teacher: "Mevr. Maes" });
  assert.deepEqual(parseLessonCell("2 uur"), { hours: 2, teacher: null });
  assert.deepEqual(parseLessonCell("5,0"), { hours: 5, teacher: null });
  assert.equal(parseLessonCell(""), null);
  assert.equal(parseLessonCell("-"), null);
  assert.equal(parseLessonCell("0"), null);
  assert.deepEqual(parseLessonCell("Peeters"), { error: '"Peeters" begint niet met een aantal lesuren' });
  assert.deepEqual(parseLessonCell("44"), { error: "44 lesuren is te veel voor één week" });
});

test("klassen naast elkaar, een totaalrij en lege cellen", () => {
  const table = parseLessonTable("Vak\t1A\t1B\nNederlands\t5 Janssens\t5\nWiskunde\t4\t\nTotaal\t9\t5");
  assert.deepEqual(table.classes, ["1A", "1B"]);
  assert.deepEqual(table.subjects, ["Nederlands", "Wiskunde"]);
  assert.deepEqual(
    table.cells.map((c) => [c.subject, c.className, c.hours, c.teacher]),
    [
      ["Nederlands", "1A", 5, "Janssens"],
      ["Nederlands", "1B", 5, null],
      ["Wiskunde", "1A", 4, null],
    ],
  );
  assert.deepEqual(table.problems, []);
});

test("klassen onder elkaar worden herkend", () => {
  const table = parseLessonTable("Klas;Nederlands;Wiskunde\n1A;5;4\n1B;5;x");
  assert.deepEqual(table.classes, ["1A", "1B"]);
  assert.deepEqual(table.subjects, ["Nederlands", "Wiskunde"]);
  assert.equal(table.cells.length, 3);
});

test("klasnamen die niet met een cijfer beginnen, als ze al in de gegevens staan", () => {
  const table = parseLessonTable("Klas;Nederlands\nBouw;3\nHout;3", ["Bouw", "Hout"]);
  assert.deepEqual(table.classes, ["Bouw", "Hout"]);
});

test("een leerkracht herkennen aan naam of code", () => {
  const teachers = [
    { id: "p", name: "Mevr. Peeters", code: "PEE" },
    { id: "j", name: "Dhr. Janssens", code: null },
    { id: "m1", name: "Mevr. Maes", code: null },
    { id: "m2", name: "Dhr. Maes", code: null },
  ];
  assert.equal(matchTeacher("pee", teachers), "p");
  assert.equal(matchTeacher("Peeters", teachers), "p");
  assert.equal(matchTeacher("Katrien Peeters", teachers), "p");
  assert.equal(matchTeacher("Janssens", teachers), "j");
  assert.equal(matchTeacher("Maes", teachers), null, "twee leerkrachten heten Maes");
  assert.equal(matchTeacher("Mevr. Maes", teachers), "m1");
});

test("overnemen: nieuwe klassen en leerkrachten, bestaande cellen aangepast", () => {
  const a = blankClass("1A");
  const peeters = blankTeacher("Mevr. Peeters");
  const start: SchoolData = { grid, teachers: [peeters], classes: [a], rooms: [], lessons: [] };
  const table = parseLessonTable("Vak\t1A\t1B\nNederlands\t5 Peeters\t5 Nieuwe Collega\nWiskunde\t4\t4 Nieuwe Collega");
  const result = applyLessonTable(start, table);
  assert.deepEqual(result.classesAdded, ["1B"]);
  assert.deepEqual(result.teachersAdded, ["Nieuwe Collega"]);
  assert.equal(result.cells, 4);
  assert.equal(result.data.teachers.length, 2);
  const b = result.data.classes.find((c) => c.name === "1B")!;
  assert.deepEqual(tableCell(result.data, "Nederlands", a.id).own?.teacher_ids, [peeters.id]);
  assert.equal(tableCell(result.data, "Wiskunde", b.id).hours, 4);
  // Nog eens plakken met andere uren past de cel aan in plaats van een tweede les te maken.
  const again = applyLessonTable(result.data, parseLessonTable("Vak\t1A\nNederlands\t6"));
  assert.equal(tableCell(again.data, "Nederlands", a.id).hours, 6);
  assert.equal(again.data.lessons.length, result.data.lessons.length);
  assert.deepEqual(tableCell(again.data, "Nederlands", a.id).own?.teacher_ids, [peeters.id], "zonder naam blijft de leerkracht");
});

test("de tabel naar Excel kopiëren en terugplakken geeft dezelfde lessen", () => {
  const a = blankClass("1A");
  const b = blankClass("1B");
  const peeters = { ...blankTeacher("Mevr. Peeters"), code: "PEE" };
  const start: SchoolData = {
    grid,
    rooms: [],
    teachers: [peeters],
    classes: [a, b],
    lessons: [
      { id: "l1", subject: "Nederlands", teacher_ids: [peeters.id], class_ids: [a.id], hours: 5, room_type: "klas" },
      { id: "l2", subject: "Wiskunde", teacher_ids: [], class_ids: [b.id], hours: 4, room_type: "klas" },
      { id: "l3", subject: "LO", teacher_ids: [peeters.id], class_ids: [a.id, b.id], hours: 2, room_type: "klas" },
    ],
  };
  const text = lessonTableText(start);
  assert.equal(text, "Vak\t1A\t1B\nNederlands\t5 Mevr. Peeters\t\nWiskunde\t\t4\nLO\t2\t2\nTotaal\t7\t6");
  const empty: SchoolData = { ...start, lessons: [] };
  const back = applyLessonTable(empty, parseLessonTable(text, ["1A", "1B"]));
  assert.equal(back.teachersAdded.length, 0);
  assert.equal(tableCell(back.data, "Nederlands", a.id).own?.teacher_ids[0], peeters.id);
  assert.equal(tableCell(back.data, "Wiskunde", b.id).hours, 4);
  assert.equal(tableCell(back.data, "LO", b.id).hours, 2);
});

test("een vak dat twee keer bij dezelfde klas staat, wordt gemeld", () => {
  const table = parseLessonTable("Vak\t1A\nNederlands\t5\nnederlands\t3");
  assert.deepEqual(table.cells.map((c) => c.hours), [5]);
  assert.deepEqual(table.problems, ["nederlands, 1A: staat twee keer in de tabel, Roostr nam de eerste"]);
});

test("een leeg Excel-blad met de klassen en een vakkenlijst die erbij past", () => {
  assert.equal(presetForClasses(["OV3 Bouw"])[0], "Project algemene vakken");
  assert.equal(presetForClasses(["OV1 A"])[0], "Zelfredzaamheid");
  assert.equal(presetForClasses(["1A"])[0], "Nederlands");
  const a = blankClass("OV3 Bouw");
  const empty: SchoolData = { grid, rooms: [], teachers: [], classes: [a], lessons: [] };
  const [sheet, help] = lessonTableTemplate(empty);
  assert.equal(sheet.name, "Lessentabel");
  assert.deepEqual(sheet.rows[0], [{ value: "Vak", style: "kop" }, { value: "OV3 Bouw", style: "kop" }]);
  assert.deepEqual(sheet.rows[1], ["Project algemene vakken", ""]);
  assert.equal(help.name, "Uitleg");
  const filled: SchoolData = { ...empty, lessons: [{ id: "l", subject: "Atelier", teacher_ids: [], class_ids: [a.id], hours: 12, room_type: "klas" }] };
  assert.deepEqual(lessonTableTemplate(filled, ["Stage"])[0].rows.slice(1), [["Atelier", "12"], ["Stage", ""]]);
});

test("zelf kiezen wie een onbekende naam of code is", () => {
  const a = blankClass("1A");
  const houben = blankTeacher("Mevr. Houben");
  const start: SchoolData = { grid, rooms: [], teachers: [houben], classes: [a], lessons: [] };
  const table = parseLessonTable("Vak\t1A\nAtelier\t12 MH\nKeuken\t4 MH\nLO\t2 Dhr. Nieuw");
  const auto = applyLessonTable(start, table);
  assert.deepEqual(auto.unmatched, ["MH", "Dhr. Nieuw"]);
  assert.deepEqual(auto.teachersAdded, ["MH", "Dhr. Nieuw"]);
  const picked = applyLessonTable(start, table, { mh: houben.id });
  assert.deepEqual(picked.unmatched, ["MH", "Dhr. Nieuw"]);
  assert.deepEqual(picked.teachersAdded, ["Dhr. Nieuw"]);
  assert.equal(tableCell(picked.data, "Keuken", a.id).own?.teacher_ids[0], houben.id);
  assert.equal(applyLessonTable(start, table, { mh: "verzonnen" }).teachersAdded.length, 2);
});
