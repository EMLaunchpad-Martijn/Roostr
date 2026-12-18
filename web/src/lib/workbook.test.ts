import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { demoSchool } from "./demo";
import { applyImport, guessMapping, parseDay, parsePeriods, parseTable } from "./import";
import { parseSchoolData, type SchoolData } from "./school-schema";
import type { Placement } from "./types";
import { unzipSync, strFromU8 } from "fflate";
import { aboutSheet, aboutSheetName, applyWorkbook, exampleSheets, planWorkbook, rosterSheets, schoolSheets, sheetLogo } from "./workbook";
import { cellText, cleanRows, fileKind, readWorkbook, WorkbookError } from "./xlsx-read";
import { excelDate, isDateFormat, readXls, rkValue, XlsError } from "./xls-read";
import { columnLetter, sheetNames, writeWorkbook } from "./xlsx-write";

const days = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"];
const empty = (): SchoolData => ({
  grid: { days, periods: ["1", "2", "3", "4", "5", "6"], closed: [{ day: 2, period: 5 }] },
  teachers: [],
  classes: [],
  rooms: [],
  lessons: [],
});

const demoData = (): SchoolData =>
  structuredClone({
    grid: demoSchool.grid,
    teachers: demoSchool.teachers,
    classes: demoSchool.classes,
    rooms: demoSchool.rooms,
    lessons: demoSchool.lessons,
  });

const toBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

/** Namen in plaats van id's, zodat twee scholen te vergelijken zijn. */
function shape(data: SchoolData) {
  const teacher = new Map(data.teachers.map((t) => [t.id, t.name]));
  const klas = new Map(data.classes.map((c) => [c.id, c.name]));
  const room = new Map(data.rooms.map((r) => [r.id, r.name]));
  const slots = (list: { day: number; period: number }[]) => list.map((s) => `${s.day}/${s.period}`).sort();
  return {
    teachers: data.teachers.map((t) => ({
      name: t.name,
      max: t.max_periods_per_day ?? null,
      days: t.max_days_per_week ?? null,
      target: t.target_hours ?? null,
      role: t.role ?? null,
      run: t.max_consecutive ?? null,
      halves: t.free_half_days ?? null,
      room: t.home_room_id ? room.get(t.home_room_id) : null,
      unavailable: slots(t.unavailable),
      wishes: slots(t.wishes.map((w) => w.slot)),
    })),
    classes: data.classes.map((c) => ({
      name: c.name,
      size: c.size,
      max: c.max_periods_per_day ?? null,
      room: c.home_room_id ? room.get(c.home_room_id) : null,
      away: slots(c.unavailable ?? []),
      wishes: slots((c.wishes ?? []).map((w) => w.slot)),
      titular: c.titular_id ? teacher.get(c.titular_id) : null,
      bus: c.full_days ?? false,
    })),
    rooms: data.rooms.map((r) => ({ name: r.name, type: r.type, capacity: r.capacity, closed: slots(r.unavailable ?? []) })),
    lessons: data.lessons.map((l) => ({
      subject: l.subject,
      teachers: l.teacher_ids.map((id) => teacher.get(id)),
      classes: l.class_ids.map((id) => klas.get(id)),
      hours: l.hours,
      type: l.room_type,
      rooms: (l.room_ids ?? []).map((id) => room.get(id)),
      size: l.size ?? null,
      max: l.max_per_day ?? null,
      blocks: l.double_periods ?? 0,
      cluster: l.cluster ?? null,
      moment: l.moment ?? null,
      not: (l.not_periods ?? []).join(","),
      notDays: (l.not_days ?? []).join(","),
      group: l.day_group ?? null,
    })),
  };
}

test("kolomletters en namen van tabbladen", () => {
  assert.deepEqual([0, 25, 26, 27, 701, 702].map(columnLetter), ["A", "Z", "AA", "AB", "ZZ", "AAA"]);
  assert.deepEqual(sheetNames(["Klas: 1A/1B", "klas  1a 1b", "", "x".repeat(40)]), [
    "Klas 1A 1B",
    "klas 1a 1b (2)",
    "Blad 3",
    "x".repeat(31),
  ]);
});

test("een geschreven werkmap is terug te lezen, met tekens die XML niet lust", async () => {
  const bytes = writeWorkbook([
    { name: "Eén", rows: [[{ value: "Vak", style: "kop" }, { value: "Uren", style: "kop" }], ["Wiskunde & <co> \"x\"", 4], [], ["  ", null, 2.5]] },
    { name: "Twee", rows: [[{ value: "Regel 1\nRegel 2", style: "blok" }, "é\u0001ü"]] },
    { name: "Leeg", rows: [] },
  ]);
  assert.equal(fileKind(bytes), "xlsx");
  const sheets = await readWorkbook(toBuffer(bytes));
  assert.deepEqual(sheets, [
    { name: "Eén", rows: [["Vak", "Uren", ""], ['Wiskunde & <co> "x"', "4", ""], ["", "", "2.5"]] },
    { name: "Twee", rows: [["Regel 1\nRegel 2", "éü"]] },
  ]);
});

test("cellen worden leesbare tekst", () => {
  assert.equal(cellText(4), "4");
  assert.equal(cellText(0.1 + 0.2), "0.3");
  assert.equal(cellText(true), "ja");
  assert.equal(cellText(new Date(Date.UTC(2026, 8, 1))), "01/09/2026");
  assert.equal(cellText(new Date(Date.UTC(1899, 11, 30, 8, 25))), "8:25");
  assert.equal(cellText(null), "");
  assert.deepEqual(cleanRows([["a", null, null], [null, null, null], [1, "b", null]]), [["a", ""], ["1", "b"]]);
});

test("andere bestanden krijgen een duidelijke melding", async () => {
  const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]);
  assert.equal(fileKind(xls), "oud-excel");
  await assert.rejects(readWorkbook(toBuffer(xls)), (e: unknown) => e instanceof WorkbookError && /oude Excel-bestand niet lezen \(Het bestand is te kort\)/.test(e.message));
  assert.equal(fileKind(new TextEncoder().encode("Vak;Uren")), "tekst");
  const brokenZip = new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3, 4, 5, 6]);
  await assert.rejects(readWorkbook(toBuffer(brokenZip)), (e: unknown) => e instanceof WorkbookError && /kon dit bestand niet lezen/.test(e.message));
  const noData = writeWorkbook([{ name: "Leeg", rows: [] }]);
  await assert.rejects(readWorkbook(toBuffer(noData)), /geen gegevens/);
});

test("dagen en lesuren in gewone taal", () => {
  assert.equal(parseDay("woensdag", days), 2);
  assert.equal(parseDay("Woe", days), 2);
  assert.equal(parseDay("ma", days), 0);
  assert.equal(parseDay("d", days), null, "dinsdag of donderdag: onduidelijk");
  assert.equal(parseDay("5", days), 4);
  assert.equal(parseDay("zaterdag", days), null);
  const periods = ["1", "2", "3", "4", "5", "6"];
  assert.deepEqual(parsePeriods("3", periods), [2]);
  assert.deepEqual(parsePeriods("1-3", periods), [0, 1, 2]);
  assert.deepEqual(parsePeriods("1 t/m 2, 6", periods), [0, 1, 5]);
  assert.deepEqual(parsePeriods("", periods), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(parsePeriods("Hele dag", periods), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(parsePeriods("namiddag", periods), [3, 4, 5]);
  assert.deepEqual(parsePeriods("01/04/2026", periods), [0, 1, 2, 3], "Excel maakte van 1-4 een datum");
  assert.equal(parsePeriods("7", periods), null);
  assert.equal(parsePeriods("soms", periods), null);
  assert.deepEqual(parsePeriods("8:25", ["8:25", "9:15"]), [0]);
});

test("beschikbaarheid importeren vervangt wat er stond voor die lesuren", () => {
  let data = applyImport(empty(), "leerkrachten", [["Peeters"], ["Claes"]], { naam: 0, max: null, dagen: null, lokaal: null }, false).data;
  const rows = parseTable(
    "Leerkracht\tDag\tLesuur\tSoort\n" +
      "Peeters\tWoensdag\t\tNiet beschikbaar\n" +
      "Peeters\tMaandag\t1-2\tLiever niet\n" +
      "Claes\tvrijdag\t6\t\n" +
      "Jansen\tMaandag\t1\t\n" +
      "Claes\tZondag\t1\t\n" +
      "Claes\tMaandag\t9\t\n",
  );
  const { mapping, hasHeader } = guessMapping(rows, "beschikbaarheid");
  assert.ok(hasHeader);
  let result = applyImport(data, "beschikbaarheid", rows, mapping, hasHeader);
  assert.equal(result.added, 3);
  assert.deepEqual(result.skipped.map((s) => s.row), [5, 6, 7]);
  data = result.data;
  const [peeters, claes] = data.teachers;
  assert.equal(peeters.unavailable.length, 5, "woensdag, zonder het gesloten zesde uur");
  assert.deepEqual(peeters.wishes.map((w) => w.slot), [{ day: 0, period: 0 }, { day: 0, period: 1 }]);
  assert.deepEqual(claes.unavailable, [{ day: 4, period: 5 }]);
  // Opnieuw inlezen met een andere keuze: geen dubbels, de nieuwe keuze wint.
  result = applyImport(data, "beschikbaarheid", [["Peeters", "ma", "1", "niet"]], mapping, false);
  assert.deepEqual(result.data.teachers[0].wishes.map((w) => w.slot), [{ day: 0, period: 1 }]);
  assert.ok(result.data.teachers[0].unavailable.some((s) => s.day === 0 && s.period === 0));
  assert.ok(parseSchoolData(result.data).ok);
});

test("beschikbaarheid van een klas: niet op school of liever geen les", () => {
  let data = applyImport(empty(), "klassen", [["1A"]], guessMapping([["1A"]], "klassen").mapping, false).data;
  const rows = parseTable("Klas\tDag\tLesuur\tSoort\n1A\tMaandag\t6\tLiever niet\n1A\tDinsdag\t1\tNiet\n");
  const { mapping, hasHeader } = guessMapping(rows, "beschikbaarheid");
  const result = applyImport(data, "beschikbaarheid", rows, mapping, hasHeader);
  assert.equal(result.added, 2);
  data = result.data;
  assert.deepEqual((data.classes[0].wishes ?? []).map((w) => w.slot), [{ day: 0, period: 5 }]);
  assert.deepEqual(data.classes[0].unavailable, [{ day: 1, period: 0 }]);
  // Opnieuw inlezen als "niet": de wens vervalt.
  const again = applyImport(data, "beschikbaarheid", [["1A", "ma", "6", "niet"]], mapping, false).data;
  assert.deepEqual(again.classes[0].wishes ?? [], []);
  assert.ok(parseSchoolData(again).ok);
});

test("lesopdrachten: meerdere leerkrachten, vast lokaal en grenzen", () => {
  let data = applyImport(empty(), "lokalen", [["A101", "klas", "28"], ["Labo", "labo", "24"], ["Labo 2", "labo", "24"]], { naam: 0, soort: 1, plaatsen: 2 }, false).data;
  const rows = parseTable(
    "Vak\tLeerkracht\tKlas\tUren\tLokaal\tVast lokaal\tMax per dag\tLeerlingen\n" +
      "Project\tPeeters + Claes\t1A\t2\t\t\t99\t12\n" +
      "Chemie\tClaes\t1A\t2\tLabo\t\t\t\n" +
      "Fysica\tClaes\t1A\t2\tLabo 2\t\t\t\n" +
      "Klassenraad\tPeeters, An\t1A\t1\t\tA101 + Zolder\t1\t\n",
  );
  const { mapping } = guessMapping(rows, "lesopdrachten");
  const result = applyImport(data, "lesopdrachten", rows, mapping, true);
  data = result.data;
  assert.equal(result.added, 4);
  const [project, chemie, fysica, raad] = shape(data).lessons;
  assert.deepEqual(project.teachers, ["Peeters", "Claes"]);
  assert.equal(project.max, null, "99 lesuren per dag kan niet");
  assert.equal(project.size, 12);
  assert.deepEqual([chemie.type, chemie.rooms], ["labo", []], "Labo is een soort, ook al heet een lokaal zo");
  assert.deepEqual([fysica.type, fysica.rooms], ["labo", ["Labo 2"]]);
  assert.deepEqual(raad.teachers, ["Peeters, An"], "een komma hoort bij de naam");
  assert.deepEqual([raad.type, raad.rooms], ["klas", ["A101"]]);
  assert.deepEqual(result.warnings.map((w) => w.row), [5]);
  assert.ok(parseSchoolData(data).ok);
});

test("de demoschool gaat naar Excel en komt er ongeschonden uit terug", async () => {
  // Wat extra's dat de demoschool niet heeft.
  const data = demoData();
  data.teachers[0] = { ...data.teachers[0], role: "begeleider", max_days_per_week: 4, target_hours: 20, home_room_id: data.rooms[0].id, unavailable: [{ day: 0, period: 0 }, { day: 0, period: 1 }, { day: 3, period: 4 }] };
  data.teachers[1] = { ...data.teachers[1], max_consecutive: 3, free_half_days: 2, wishes: [{ slot: { day: 4, period: 6 }, weight: 3 }] };
  data.classes[0] = { ...data.classes[0], max_periods_per_day: 7, home_room_id: data.rooms[1].id, unavailable: [{ day: 3, period: 0 }, { day: 3, period: 1 }, { day: 3, period: 2 }], wishes: [{ slot: { day: 0, period: 7 }, weight: 3 }, { slot: { day: 1, period: 7 }, weight: 3 }], titular_id: data.teachers[1].id, full_days: true };
  data.rooms[2] = { ...data.rooms[2], unavailable: [{ day: 4, period: 0 }, { day: 4, period: 1 }] };
  data.lessons[0] = { ...data.lessons[0], room_ids: [data.rooms[0].id], cluster: "keuze", size: 12 };
  data.lessons[1] = { ...data.lessons[1], moment: "voormiddag", day_group: "sport" };
  data.lessons[2] = { ...data.lessons[2], moment: "enkel_namiddag" };
  data.lessons[3] = { ...data.lessons[3], not_periods: [0, 4, 5], not_days: [0, 2] };

  const sheets = await readWorkbook(toBuffer(writeWorkbook(schoolSheets(data))));
  assert.deepEqual(sheets.map((s) => s.name), ["Lesopdrachten", "Leerkrachten", "Klassen", "Lokalen", "Beschikbaarheid", "Vrije dagen"]);
  const plan = planWorkbook(sheets);
  assert.deepEqual(plan.parts.map((p) => p.kind), ["lokalen", "leerkrachten", "klassen", "lesopdrachten", "beschikbaarheid", "vrijedagen"]);
  assert.equal(plan.unknown.length, 0);

  const blank: SchoolData = { grid: data.grid, teachers: [], classes: [], rooms: [], lessons: [] };
  const result = applyWorkbook(blank, plan);
  for (const part of result.parts) {
    assert.deepEqual(part.result.skipped, [], part.kind);
    assert.deepEqual(part.result.warnings, [], part.kind);
  }
  const sortByName = <T extends { name?: string; subject?: string }>(list: T[]) =>
    [...list].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const a = shape(data);
  const b = shape(result.data);
  assert.deepEqual(sortByName(b.rooms), sortByName(a.rooms));
  assert.deepEqual(sortByName(b.classes), sortByName(a.classes));
  assert.deepEqual(sortByName(b.teachers), sortByName(a.teachers));
  assert.deepEqual(b.lessons, a.lessons);
  assert.ok(parseSchoolData(result.data).ok);
});

test("een werkmap van een school (bewaard met LibreOffice) wordt herkend en ingelezen", async () => {
  const file = await readFile(new URL("./fixtures/school.xlsx", import.meta.url));
  const sheets = await readWorkbook(toBuffer(file));
  const plan = planWorkbook(sheets);
  assert.deepEqual(
    plan.parts.map((p) => [p.sheet.name, p.kind, p.rowCount]),
    [
      ["Lokalen", "lokalen", 4],
      ["Personeel", "leerkrachten", 3],
      ["Klassen", "klassen", 2],
      ["Opdrachten 1ste graad", "lesopdrachten", 6],
      ["Afwezigheden", "beschikbaarheid", 4],
    ],
  );
  assert.deepEqual(plan.unknown.map((s) => s.name), ["Info"]);

  const result = applyWorkbook(empty(), plan);
  const by = Object.fromEntries(result.parts.map((p) => [p.kind, p.result]));
  assert.equal(by.lokalen.added, 4);
  assert.equal(by.leerkrachten.added, 3);
  assert.deepEqual(by.leerkrachten.warnings.map((w) => w.reason), ["lokaal Zolder bestaat niet, dus niet ingevuld"]);
  assert.equal(by.lesopdrachten.added, 5);
  assert.deepEqual(by.lesopdrachten.created, { leerkrachten: 0, klassen: 0 }, "iedereen stond al in Personeel, en de rij van Dubois is overgeslagen");
  assert.deepEqual(by.lesopdrachten.skipped.map((s) => s.reason), ["aantal uren is geen getal tussen 1 en 40"]);
  assert.equal(by.beschikbaarheid.added, 3);
  assert.deepEqual(by.beschikbaarheid.skipped.map((s) => s.reason), ["leerkracht, klas of lokaal Onbekend bestaat niet"]);

  const school = shape(result.data);
  assert.deepEqual(school.rooms.find((r) => r.name === "T1"), { name: "T1", type: "techniek", capacity: 24, closed: [] });
  const claes = school.teachers.find((t) => t.name === "Claes")!;
  assert.deepEqual([claes.days, claes.room, claes.unavailable.length], [3, "Labo 1", 6]);
  const peeters = school.teachers.find((t) => t.name === "Peeters")!;
  assert.deepEqual([peeters.max, peeters.room, peeters.wishes], [6, "A101", ["2/2"]]);
  const willems = school.teachers.find((t) => t.name === "Willems")!;
  assert.deepEqual(willems.unavailable, ["1/0", "1/1"], "de datum 1 februari is lesuur 1 tot 2");
  const nw = school.lessons.find((l) => l.subject === "Natuurwetenschappen")!;
  assert.deepEqual([nw.type, nw.rooms, nw.hours], ["labo", ["Labo 1"], 2]);
  const techniek = school.lessons.find((l) => l.subject === "Techniek")!;
  assert.deepEqual([techniek.teachers, techniek.type, techniek.hours], [["Claes", "Willems"], "techniek", 2]);
  assert.ok(parseSchoolData(result.data).ok);
});

test("bij twijfel over een tabblad kiest Roostr niet", () => {
  const plan = planWorkbook([
    { name: "Blad1", rows: [["Naam"], ["Peeters"]] },
    { name: "Leerkrachten", rows: [["Naam"], ["Peeters"]] },
    { name: "1ste graad", rows: [["Vak", "Leerkracht", "Klas", "Uren"], ["Wiskunde", "Peeters", "1A", "4"]] },
    { name: "2de graad", rows: [["Vak", "Leerkracht", "Klas", "Uren"], ["Wiskunde", "Peeters", "3A", "4"]] },
    { name: "Zonder kop", rows: [["Wiskunde", "Peeters", "1A", "4"]] },
  ]);
  assert.deepEqual(plan.parts.map((p) => [p.sheet.name, p.kind]), [
    ["Leerkrachten", "leerkrachten"],
    ["1ste graad", "lesopdrachten"],
    ["2de graad", "lesopdrachten"],
  ]);
  assert.deepEqual(plan.unknown.map((s) => s.name), ["Blad1", "Zonder kop"]);
});

test("het voorbeeldbestand is zelf in te lezen", async () => {
  const sheets = await readWorkbook(toBuffer(writeWorkbook(exampleSheets())));
  const plan = planWorkbook(sheets);
  assert.equal(plan.unknown.length, 0);
  const result = applyWorkbook(empty(), plan);
  for (const part of result.parts) {
    assert.deepEqual(part.result.skipped, [], part.kind);
    assert.deepEqual(part.result.warnings, [], part.kind);
  }
  assert.equal(result.data.lessons.length, 8);
  assert.deepEqual(result.data.lessons.map((l) => l.week ?? null).slice(-3), [null, "A", "B"]);
  assert.deepEqual(result.data.lessons.map((l) => l.moment ?? null).slice(2, 5), ["voormiddag", null, "namiddag"]);
  assert.equal(result.data.teachers.length, 5);
  assert.deepEqual(result.data.rooms.find((r) => r.name === "Sporthal")?.unavailable, [{ day: 2, period: 0 }, { day: 2, period: 1 }]);
  assert.ok(parseSchoolData(result.data).ok);
});

test("het rooster als werkmap: lijst en weekroosters per klas, leerkracht en lokaal", async () => {
  const school = demoData();
  const lesson = school.lessons[0];
  const room = school.rooms[0];
  const placements: Placement[] = [
    { lesson_id: lesson.id, day: 1, period: 2, room_id: room.id },
    { lesson_id: lesson.id, day: 0, period: 0, room_id: room.id },
    { lesson_id: "bestaat-niet", day: 0, period: 1, room_id: room.id },
  ];
  const sheets = await readWorkbook(toBuffer(writeWorkbook(rosterSheets(school, placements))));
  assert.deepEqual(sheets.map((s) => s.name), ["Alle lessen", "Per klas", "Per leerkracht", "Per lokaal"]);
  const [list, perClass, perTeacher, perRoom] = sheets;
  assert.equal(list.rows.length, 3);
  assert.deepEqual(list.rows[1].slice(0, 2), [school.grid.days[0], "1"]);
  const klas = school.classes.find((c) => c.id === lesson.class_ids[0])!;
  const teacher = school.teachers.find((t) => t.id === lesson.teacher_ids[0])!;
  assert.equal(perClass.rows[0][0], klas.name);
  assert.deepEqual(perClass.rows[1], ["Lesuur", ...school.grid.days]);
  assert.equal(perClass.rows[2][0], `1\n${school.grid.periods[0]}`);
  assert.equal(perClass.rows[2][1], [lesson.subject, teacher.name, room.name].join("\n"));
  assert.equal(perClass.rows[4][2], [lesson.subject, teacher.name, room.name].join("\n"));
  assert.equal(perTeacher.rows[0][0], teacher.name);
  assert.equal(perRoom.rows[0][0], room.name);
  assert.ok(perRoom.rows[2][1].startsWith(lesson.subject));
});

const logoPng = () => readFile(new URL("../../public/roostr-logo-liggend.png", import.meta.url)).then((b) => new Uint8Array(b));

test("het rooster met hoofding: logo en titel op elk blad, de koprij blijft vastgezet", async () => {
  const school = demoData();
  const lesson = school.lessons[0];
  const placements: Placement[] = [{ lesson_id: lesson.id, day: 0, period: 0, room_id: school.rooms[0].id }];
  const logo = sheetLogo(await logoPng());
  const specs = rosterSheets(school, placements, { title: "Rooster Demoschool", logo });
  assert.equal(specs[0].frozenRows, 4);
  const bytes = writeWorkbook(specs);
  const files = unzipSync(bytes);
  // Het logo staat één keer in het bestand; elk blad heeft een eigen tekening die ernaar verwijst.
  assert.deepEqual(files["xl/media/image1.png"], logo.png);
  assert.deepEqual(Object.keys(files).filter((name) => name.startsWith("xl/media/")), ["xl/media/image1.png"]);
  for (let i = 1; i <= 4; i++) {
    assert.match(strFromU8(files[`xl/worksheets/sheet${i}.xml`]), /<drawing r:id="rId1"\/>/);
    assert.match(strFromU8(files[`xl/worksheets/_rels/sheet${i}.xml.rels`]), new RegExp(`drawings/drawing${i}\\.xml`));
    assert.match(strFromU8(files[`xl/drawings/_rels/drawing${i}.xml.rels`]), /media\/image1\.png/);
  }
  assert.match(strFromU8(files["[Content_Types].xml"]), /Extension="png" ContentType="image\/png"/);
  assert.match(strFromU8(files["xl/worksheets/sheet1.xml"]), /ySplit="4"/);
  // Het bestand blijft gewoon leesbaar; de lege rijen van de hoofding vallen weg.
  const sheets = await readWorkbook(toBuffer(bytes));
  assert.deepEqual(sheets.map((s) => s.name), ["Alle lessen", "Per klas", "Per leerkracht", "Per lokaal"]);
  assert.equal(sheets[0].rows[0][0], "Rooster Demoschool");
  assert.deepEqual(sheets[0].rows[1].slice(0, 3), ["Dag", "Lesuur", "Tijd"]);
  assert.equal(sheets[1].rows[0][0], "Rooster Demoschool");
});

test("zonder hoofding staat er geen tekening in de werkmap", () => {
  const files = unzipSync(writeWorkbook(rosterSheets(demoData(), [])));
  assert.ok(!Object.keys(files).some((name) => name.includes("drawing") || name.includes("media")));
  assert.ok(!strFromU8(files["[Content_Types].xml"]).includes("image/png"));
});

test("het blad “Over dit bestand” telt niet mee bij het inlezen", async () => {
  const data = demoData();
  const logo = sheetLogo(await logoPng());
  const bytes = writeWorkbook([aboutSheet(logo, "17/12/2026"), ...schoolSheets(data)]);
  const sheets = await readWorkbook(toBuffer(bytes));
  assert.equal(sheets[0].name, aboutSheetName);
  assert.match(sheets[0].rows[1][0], /17\/12\/2026/);
  const plan = planWorkbook(sheets);
  assert.deepEqual(plan.unknown, []);
  assert.ok(!plan.parts.some((part) => part.sheet.name === aboutSheetName));
  // Het eigen bestand weer inlezen in dezelfde school verandert niets: alles staat er al.
  const again = applyWorkbook(data, plan);
  assert.deepEqual(again.data.lessons, data.lessons);
  assert.deepEqual(again.data.teachers.map((t) => t.name), data.teachers.map((t) => t.name));
  assert.equal(again.data.classes.length, data.classes.length);
  assert.equal(again.data.rooms.length, data.rooms.length);
  const lessons = again.parts.find((part) => part.kind === "lesopdrachten")!.result;
  assert.equal(lessons.added, 0);
  assert.equal(lessons.skipped.length, data.lessons.length);
  assert.match(lessons.skipped[0].reason, /staat er al$/);
});

test("een lesopdracht die er al staat, komt er bij het inlezen niet nog eens bij", () => {
  const data = demoData();
  const lesson = data.lessons[0];
  const teacher = data.teachers.find((t) => t.id === lesson.teacher_ids[0])!.name;
  const klas = data.classes.find((c) => c.id === lesson.class_ids[0])!.name;
  const rows = [
    ["Vak", "Leerkracht", "Klas", "Uren"],
    [lesson.subject.toUpperCase(), teacher, klas, String(lesson.hours)],
    [lesson.subject, teacher, klas, String(lesson.hours + 1)],
    ["Schaken", teacher, klas, "1"],
    ["Schaken", teacher, klas, "1"],
  ];
  const result = applyImport(data, "lesopdrachten", rows, guessMapping(rows, "lesopdrachten").mapping, true);
  // Andere uren of een nieuw vak komen er wel bij; twee gelijke rijen in één bestand ook.
  assert.equal(result.added, 3);
  assert.deepEqual(result.skipped.map((s) => s.row), [2]);
});

test("de kolom Week: A, B of elke week, en een onbekende waarde geeft een waarschuwing", () => {
  const rows = [
    ["Vak", "Leerkracht", "Klas", "Uren", "Week"],
    ["Aardrijkskunde", "Claes", "1A", "1", "A"],
    ["Geschiedenis", "Maes", "1A", "1", "week b"],
    ["Wiskunde", "Peeters", "1A", "4", ""],
    ["Frans", "Jacobs", "1A", "3", "elke week"],
    ["Muziek", "Wouters", "1A", "1", "C"],
    // Dezelfde les in de andere week is een andere lesopdracht.
    ["Aardrijkskunde", "Claes", "1A", "1", "B-week"],
  ];
  const guess = guessMapping(rows, "lesopdrachten");
  assert.equal(guess.mapping.week, 4);
  const result = applyImport(empty(), "lesopdrachten", rows, guess.mapping, true);
  assert.deepEqual(result.data.lessons.map((l) => l.week ?? null), ["A", "B", null, null, null, "B"]);
  assert.deepEqual(result.warnings.map((w) => w.row), [6]);
  assert.match(result.warnings[0].reason, /week "C" is geen A of B/);
  assert.ok(parseSchoolData(result.data).ok);

  // Heen en terug via een werkmap: de week blijft bewaard, en opnieuw inlezen verdubbelt niets.
  const again = applyWorkbook(result.data, planWorkbook(schoolSheets(result.data).map((s) => ({ name: s.name, rows: cleanRows(s.rows.map((r) => r.map((c) => (c && typeof c === "object" ? c.value : c)))) }))));
  assert.deepEqual(again.data.lessons, result.data.lessons);
});

test("een oud Excel-bestand (.xls) leest hetzelfde als de .xlsx-versie", async () => {
  const xlsx = await readWorkbook(toBuffer(await readFile(new URL("./fixtures/school.xlsx", import.meta.url))));
  const xls = await readWorkbook(toBuffer(await readFile(new URL("./fixtures/school.xls", import.meta.url))));
  assert.deepEqual(xls, xlsx);
  assert.deepEqual(planWorkbook(xls).parts.map((p) => p.kind), ["lokalen", "leerkrachten", "klassen", "lesopdrachten", "beschikbaarheid"]);
});

test(".xls: veel teksten over meerdere records, datums, uren, ja/nee, formules en de ministroom", async () => {
  const sheets = await readWorkbook(toBuffer(await readFile(new URL("./fixtures/extra.xls", import.meta.url))));
  assert.deepEqual(sheets.map((s) => [s.name, s.rows.length]), [["Véél tekst", 401], ["Klein", 3]], "een leeg blad valt weg");
  const [big, small] = sheets;
  assert.deepEqual(big.rows[0], ["Naam", "Datum", "Uur", "Getal", "Waar", "Formule"]);
  assert.deepEqual(big.rows[1], ["Leerkracht 0 – Zoë Ńowak", "01/09/2026", "8:25", "0", "ja", "Leerkracht 0 – Zoë Ńowak !"]);
  assert.deepEqual(big.rows[400], [`Leerkracht 399 – Zoë Ńowak ${"x".repeat(399 % 17)}`, "10/09/2026", "8:25", "598.5", "nee", "399"]);
  assert.deepEqual(small.rows, [["Klas", "Leerlingen", "", ""], ["1A", "12", "", ""], ["", "", "-3.25", "1234567"]]);
  const tiny = await readWorkbook(toBuffer(await readFile(new URL("./fixtures/tiny.xls", import.meta.url))));
  assert.deepEqual(tiny[0].rows, [["Klas", "Uren"], ["1A", "3"]]);
});

test(".xls: getallen in RK-vorm, datumformaten en kapotte bestanden", () => {
  assert.equal(rkValue((12 << 2) | 2), 12);
  assert.equal(rkValue((1234 << 2) | 3), 12.34);
  assert.equal(rkValue((-5 << 2) | 2), -5);
  assert.equal(rkValue(0x3ff00000), 1, "1.0 als de hoge 30 bits van een double");
  assert.ok(isDateFormat("dd/mm/yyyy"));
  assert.ok(isDateFormat("[$-813]h:mm"));
  assert.ok(!isDateFormat("0.00"));
  assert.ok(!isDateFormat('"dag "0'));
  assert.ok(!isDateFormat("General"));
  assert.equal(excelDate(46266, false).toISOString().slice(0, 10), "2026-09-01");
  assert.throws(() => readXls(new Uint8Array(600).fill(0xd0)), XlsError);
});
