import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "./fixtures/solver-parity.json";
import { campusesOf, canSwitchCampusAfter, classCampus, lessonCampus, suitableRooms, usesCampuses } from "./campuses";
import { rosterIcs } from "./ical";
import { applyImport, guessMapping, parseTable } from "./import";
import { checkAllMoves, findConflicts, qualityReport, scoreOf } from "./schedule-check";
import { parseSchoolData, type SchoolData } from "./school-schema";
import type { Placement, Score } from "./types";
import { planWorkbook, schoolSheets } from "./workbook";

type Case = { name: string; school: SchoolData; placements: Placement[]; score: Score };
// Twee campussen: 1A op Noord, 5A op Zuid, het labo bestaat alleen op Zuid.
const { school, placements } = (cases as unknown as Case[]).find((c) => c.name === "twee campussen")!;
const lesson = (id: string) => school.lessons.find((l) => l.id === id)!;
const codes = (s: SchoolData, p: Placement[]) => findConflicts(s, p).map((c) => c.code);

test("campussen komen van de lokalen, en tellen pas vanaf twee", () => {
  assert.deepEqual(campusesOf(school), ["Noord", "Zuid"]);
  assert.ok(usesCampuses(school));
  const one = { ...school, rooms: school.rooms.map((r) => ({ ...r, campus: "Noord" })) };
  assert.ok(!usesCampuses(one));
  assert.ok(!usesCampuses({ rooms: school.rooms.map((r) => ({ ...r, campus: null })) }));
});

test("een klas krijgt haar lessen op haar campus, behalve in een vaklokaal dat alleen elders bestaat", () => {
  assert.equal(classCampus(school, lesson("ned1")), "Noord");
  assert.deepEqual(suitableRooms(school, lesson("ned1")).map((r) => r.id), ["n1"]);
  assert.deepEqual(suitableRooms(school, lesson("ned5")).map((r) => r.id), ["z1"]);
  // Het labo ligt op Zuid: 1A moet er toch naartoe.
  assert.deepEqual(suitableRooms(school, lesson("nw1")).map((r) => r.id), ["lab"]);
  assert.equal(lessonCampus(school, lesson("ned1")), "Noord");
  assert.equal(lessonCampus(school, lesson("nw1")), "Zuid");
});

test("een vast lokaal gaat voor op de campus van de klas, en een klas zonder campus kan overal", () => {
  const fixed = { ...lesson("ned1"), id: "ned1-vast", room_ids: ["z1"] };
  assert.deepEqual(suitableRooms(school, fixed).map((r) => r.id), ["z1"]);
  const free = { ...school, classes: school.classes.map((c) => ({ ...c, campus: null })) };
  assert.deepEqual(suitableRooms(free, free.lessons.find((l) => l.id === "ned1")!).map((r) => r.id), ["n1", "z1"]);
  assert.equal(lessonCampus(free, free.lessons.find((l) => l.id === "ned1")!), null);
});

test("wisselen van campus kan in de middagpauze, en in een korte pauze alleen als de school dat aanzet", () => {
  const grid = { lunch_after: 2, breaks_after: [0, 4], campus_switch_in_break: false };
  assert.deepEqual([0, 1, 2, 3, 4].map((p) => canSwitchCampusAfter(grid, p)), [false, false, true, false, false]);
  assert.deepEqual([0, 1, 2, 3, 4].map((p) => canSwitchCampusAfter({ ...grid, campus_switch_in_break: true }, p)), [true, false, true, false, true]);
});

test("twee lesuren na elkaar op een andere campus worden gemeld, met de middagpauze ertussen niet", () => {
  // An geeft wiskunde aan 5A op Zuid en aan 1A op Noord.
  const pair = (first: number): Placement[] => [
    { lesson_id: "wis5", day: 0, period: first, room_id: "z1" },
    { lesson_id: "wis1", day: 0, period: first + 1, room_id: "n1" },
  ];
  const direct = findConflicts(school, pair(3)).filter((c) => c.code === "campus_wissel");
  assert.equal(direct.length, 1);
  assert.match(direct[0].message, /An.* maandag|An.* ma /i);
  assert.match(direct[0].message, /campus Zuid .* campus Noord/);
  // Na het 3de uur is het middagpauze.
  assert.ok(!codes(school, pair(2)).includes("campus_wissel"));
  // Na het 5de uur is er een korte pauze: die telt alleen als de school dat zegt.
  assert.ok(codes(school, pair(4)).includes("campus_wissel"));
  const lenient = { ...school, grid: { ...school.grid, campus_switch_in_break: true } };
  assert.ok(!codes(lenient, pair(4)).includes("campus_wissel"));
  // Een vrij lesuur ertussen is altijd genoeg.
  const gap: Placement[] = [pair(3)[0], { ...pair(3)[1], period: 5 }];
  assert.ok(!codes(school, gap).includes("campus_wissel"));
});

test("ook een klas wisselt niet van campus tussen twee lesuren na elkaar", () => {
  // 1A: Nederlands op Noord en dan meteen natuurwetenschappen in het labo op Zuid.
  const roster: Placement[] = [
    { lesson_id: "ned1", day: 1, period: 3, room_id: "n1" },
    { lesson_id: "nw1", day: 1, period: 4, room_id: "lab" },
  ];
  const found = findConflicts(school, roster).filter((c) => c.code === "campus_wissel");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /1A/);
});

test("een les in een lokaal op de verkeerde campus wordt gemeld", () => {
  const roster: Placement[] = [{ lesson_id: "ned1", day: 0, period: 0, room_id: "z1" }];
  const found = findConflicts(school, roster).filter((c) => c.code === "lokaal_campus");
  assert.equal(found.length, 1);
  assert.match(found[0].message, /hoort op campus Noord; Z1 ligt op campus Zuid/);
});

test("het kwaliteitsrapport telt de verplaatsingen per leerkracht", () => {
  const report = qualityReport(school, placements);
  assert.ok(report.campuses);
  // Per leerkracht en dag: het aantal campussen waar die dag les is, min één.
  const campusOf = new Map(school.rooms.map((r) => [r.id, r.campus]));
  for (const teacher of report.teachers) {
    const perDay = new Map<number, Set<string>>();
    for (const p of placements) {
      if (!lesson(p.lesson_id).teacher_ids.includes(teacher.id)) continue;
      perDay.set(p.day, (perDay.get(p.day) ?? new Set()).add(campusOf.get(p.room_id)!));
    }
    assert.equal(teacher.campusTrips, [...perDay.values()].reduce((sum, set) => sum + set.size - 1, 0), teacher.name);
  }
  // Cas geeft alleen les in het labo op Zuid en verplaatst zich dus nooit.
  assert.equal(report.teachers.find((t) => t.id === "cas")!.campusTrips, 0);
  assert.ok(report.score.campus_trips! > 0);
  assert.equal(report.score.campus_trips, report.teachers.reduce((sum, t) => sum + t.campusTrips, 0));
  // Zonder campussen geen verplaatsingen, ook al staat hetzelfde rooster er.
  const none = { ...school, rooms: school.rooms.map((r) => ({ ...r, campus: null })), classes: school.classes.map((c) => ({ ...c, campus: null })) };
  assert.equal(qualityReport(none, placements).campuses, false);
  assert.equal(scoreOf(none, placements).campus_trips, 0);
});

test("zelf plannen: een verplaatsing die een campuswissel zonder tijd geeft, wordt geweigerd", () => {
  let refused = 0;
  let allowed = 0;
  for (const source of placements.filter((p) => ["wis1", "wis5", "nw1"].includes(p.lesson_id))) {
    for (const check of checkAllMoves(school, placements, source).values()) {
      if (check.kind === "kan_niet") {
        if (check.reasons.some((r) => /geen tijd om van campus te wisselen/.test(r))) refused++;
        continue;
      }
      allowed++;
      assert.deepEqual(findConflicts(school, check.move!.placements), []);
    }
  }
  assert.ok(refused > 0, "minstens één verplaatsing botst op de campusregel");
  assert.ok(allowed > 0);
});

const empty = (): SchoolData => ({
  grid: { days: ["Maandag", "Dinsdag"], periods: ["1", "2", "3"], closed: [] },
  teachers: [],
  classes: [],
  rooms: [],
  lessons: [],
});

test("lokalen en klassen inlezen met een kolom Campus, in één schrijfwijze", () => {
  const roomRows = parseTable("Lokaal\tSoort\tPlaatsen\tCampus\nN1\tKlas\t25\tCampus Noord\nZ1\tKlas\t25\tZuid\nN2\tKlas\t25\tcampus noord\nTurnzaal\tSport\t60\t");
  const rooms = guessMapping(roomRows, "lokalen");
  assert.equal(rooms.mapping.campus, 3);
  let data = applyImport(empty(), "lokalen", roomRows, rooms.mapping, rooms.hasHeader).data;
  assert.deepEqual(data.rooms.map((r) => r.campus ?? null), ["Campus Noord", "Zuid", "Campus Noord", null]);

  const classRows = parseTable("Klas\tLeerlingen\tVestiging\n1A\t20\tCAMPUS NOORD\n5A\t18\tzuid\n3A\t22\t");
  const classes = guessMapping(classRows, "klassen");
  assert.equal(classes.mapping.campus, 2);
  data = applyImport(data, "klassen", classRows, classes.mapping, classes.hasHeader).data;
  assert.deepEqual(data.classes.map((c) => c.campus ?? null), ["Campus Noord", "Zuid", null]);
  assert.ok(parseSchoolData(data).ok, "geïmporteerde gegevens zijn geldig");
});

test("de werkmap bewaart de campus van lokalen en klassen, en leest ze weer in", () => {
  const sheets = schoolSheets(school);
  const text = (name: string) => sheets.find((s) => s.name === name)!.rows.map((row) => row.map((c) => (c && typeof c === "object" ? c.value : c)));
  assert.deepEqual(text("Lokalen")[0], ["Lokaal", "Soort", "Plaatsen", "Campus"]);
  assert.deepEqual(text("Lokalen")[1].slice(0, 4), ["N1", "Klaslokaal", 25, "Noord"]);
  const campusColumn = text("Klassen")[0].indexOf("Campus");
  assert.ok(campusColumn > 0);
  assert.deepEqual(text("Klassen")[1][campusColumn], "Noord");

  // Terug inlezen in een lege school geeft dezelfde campussen.
  const plan = planWorkbook(sheets.map((s) => ({ name: s.name, rows: text(s.name).map((row) => row.map((c) => (c == null ? "" : String(c)))) })));
  let data = empty();
  for (const part of plan.parts.filter((p) => p.kind === "lokalen" || p.kind === "klassen")) {
    data = applyImport(data, part.kind, part.sheet.rows, part.mapping, true).data;
  }
  assert.deepEqual(data.rooms.map((r) => [r.name, r.campus ?? null]), school.rooms.map((r) => [r.name, r.campus ?? null]));
  assert.deepEqual(data.classes.map((c) => [c.name, c.campus ?? null]), school.classes.map((c) => [c.name, c.campus ?? null]));
});

test("in de agenda staat de campus bij het lokaal", () => {
  const timed = { ...school, grid: { ...school.grid, periods: ["8.25", "9.15", "10.20", "12.55", "13.45", "14.45"] } };
  const result = rosterIcs(timed, placements, "leerkracht", "an", new Date(Date.UTC(2026, 8, 7)));
  assert.ok(result.ok);
  assert.match(result.ics, /LOCATION:N1\\, campus Noord/);
  assert.match(result.ics, /LOCATION:Z1\\, campus Zuid/);
});
