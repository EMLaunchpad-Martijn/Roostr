import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { demoSchool } from "./demo";
import { placeCards } from "./roster-import";
import { readSchoolFiles } from "./school-files";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";
import { teacherCodes, untisFiles, untisZip, windows1252 } from "./untis-export";
import { applyWorkbook, planWorkbook } from "./workbook";

const data = {
  grid: structuredClone(demoSchool.grid),
  teachers: [
    { id: "an", name: "Mevr. Peeters", unavailable: [], wishes: [] },
    { id: "pe", name: "Dhr. Peetermans", unavailable: [], wishes: [] },
    { id: "jo", name: "José Van Daële", unavailable: [], wishes: [], code: "JVD" },
    { id: "wi", name: "Wim Willems", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 18, unavailable: [] },
    { id: "1b", name: "1B", size: 16, unavailable: [] },
  ],
  rooms: [
    { id: "r1", name: "A101", capacity: 24, type: "klas" },
    { id: "r2", name: "A102", capacity: 24, type: "klas" },
    { id: "sp", name: "Sporthal", capacity: 60, type: "sport" },
  ],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas", double_periods: 1 },
    { id: "lo", subject: "LO", teacher_ids: ["wi"], class_ids: ["1a", "1b"], hours: 1, room_type: "sport", room_ids: ["sp"] },
    { id: "rkg", subject: "Godsdienst", teacher_ids: ["jo"], class_ids: ["1a", "1b"], hours: 1, room_type: "klas", cluster: "LBV" },
    { id: "ncz", subject: "Zedenleer", teacher_ids: ["pe"], class_ids: ["1a", "1b"], hours: 1, room_type: "klas", cluster: "LBV" },
    { id: "fr", subject: "Frans", teacher_ids: [], class_ids: ["1b"], hours: 1, room_type: "klas" },
  ],
} as unknown as SchoolData;
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "wisk", day: 0, period: 1, room_id: "r1" },
  { lesson_id: "lo", day: 1, period: 0, room_id: "sp" },
  { lesson_id: "rkg", day: 2, period: 3, room_id: "r1" },
  { lesson_id: "ncz", day: 2, period: 3, room_id: "r2" },
  { lesson_id: "fr", day: 4, period: 6, room_id: "r2" },
];

test("afkortingen: de eigen code, anders drie letters van de familienaam, zonder dubbels", () => {
  assert.deepEqual([...teacherCodes(data.teachers).values()], ["JVD", "PEE", "PEE2", "WIL"]);
});

test("GPU001 heeft een regel per klas en per leerkracht; een cluster deelt een lesnummer", () => {
  const files = untisFiles(data, placements);
  const rows = files["GPU001.TXT"].trim().split("\r\n");
  assert.deepEqual(rows, [
    '1,"1A","PEE","Wiskunde","A101",1,1',
    '1,"1A","PEE","Wiskunde","A101",1,2',
    '2,"1A","WIL","LO","Sporthal",2,1',
    '2,"1B","WIL","LO","Sporthal",2,1',
    '3,"1A","JVD","Godsdienst","A101",3,4',
    '3,"1B","JVD","Godsdienst","A101",3,4',
    '3,"1A","PEE2","Zedenleer","A102",3,4',
    '3,"1B","PEE2","Zedenleer","A102",3,4',
    '4,"1B",,"Frans","A102",5,7',
  ]);
  assert.match(files["GPU004.TXT"], /^"JVD","José Van Daële"/m);
});

test("terug ingelezen in Roostr geeft dezelfde gegevens en hetzelfde rooster", () => {
  const zip = unzipSync(untisZip(data, placements));
  assert.ok(strFromU8(zip["LEESMIJ.txt"]).includes("Smartschool"));
  // De tekenset van Windows: é is één byte.
  assert.ok(zip["GPU004.TXT"].includes(0xe9));
  const files = Object.entries(zip)
    .filter(([name]) => name.startsWith("GPU"))
    .map(([name, bytes]) => ({ name, bytes }));
  const school = readSchoolFiles(files, data.grid.periods.length);
  const blank: SchoolData = { grid: structuredClone(demoSchool.grid), teachers: [], classes: [], rooms: [], lessons: [] };
  const back = applyWorkbook(blank, planWorkbook(school.sheets)).data;
  assert.deepEqual(back.teachers.map((t) => [t.name, t.code]).sort(), data.teachers.map((t) => [t.name, teacherCodes(data.teachers).get(t.id)]).sort());
  assert.deepEqual(back.classes.map((c) => [c.name, c.size]), [["1A", 18], ["1B", 16]]);
  const lessonOf = (d: SchoolData, id: string) => d.lessons.find((l) => l.id === id)!;
  const describe = (d: SchoolData, ps: Placement[]) =>
    ps
      .map((p) => {
        const l = lessonOf(d, p.lesson_id);
        const names = (ids: string[], list: { id: string; name: string }[]) => ids.map((i) => list.find((x) => x.id === i)!.name).sort().join("+");
        return `${l.subject} ${names(l.class_ids, d.classes)} ${names(l.teacher_ids, d.teachers)} ${d.rooms.find((r) => r.id === p.room_id)?.name} ${p.day}/${p.period}`;
      })
      .sort();
  const roster = placeCards(back, school.cards);
  assert.deepEqual(roster.unmatched, []);
  assert.deepEqual(describe(back, roster.placements), describe(data, placements));
  // Wiskunde: één dubbeluur; Godsdienst en Zedenleer in dezelfde cluster.
  assert.equal(back.lessons.find((l) => l.subject === "Wiskunde")!.double_periods, 1);
  const cluster = (s: string) => back.lessons.find((l) => l.subject === s)!.cluster;
  assert.ok(cluster("Godsdienst") && cluster("Godsdienst") === cluster("Zedenleer"));
});

test("de tekenset van Windows: bijzondere tekens op hun plaats, de rest een vraagteken", () => {
  assert.deepEqual([...windows1252("é€’✓")], [0xe9, 0x80, 0x92, 0x3f]);
});
