import assert from "node:assert/strict";
import { test } from "node:test";
import type { CarePlan } from "./care";
import { careSheets, dutySheets, substitutionSheets } from "./daily-sheets";
import type { DutyPlan } from "./duties";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";
import { writeWorkbook } from "./xlsx-write";

const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8:25", "9:15", "10:20", "11:10"], closed: [], breaks_after: [1], lunch_after: 3, holidays: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
  ],
  classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
  rooms: [{ id: "r1", name: "Lokaal 1", capacity: 20, type: "klas" }],
  lessons: [{ id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" }],
} as unknown as SchoolData;
const placements: Placement[] = [{ lesson_id: "wisk", day: 0, period: 0, room_id: "r1" }];
const text = (cells: unknown[]) => cells.map((c) => (c && typeof c === "object" ? (c as { value: unknown }).value : c));

test("toezichten: elke pauze van een plaats, met wie er staat en wat nog open is", () => {
  const plan: DutyPlan = {
    posts: [{ id: "spel", name: "Speelplaats", needed: 2, breaks: [{ day: 0, after: 1 }] }],
    assignments: [{ day: 0, after: 1, postId: "spel", teacherIds: ["an"] }],
  };
  const [list, per] = dutySheets(data, plan);
  assert.deepEqual(text(list.rows[1]), ["ma", "Pauze na het 2de lesuur", "Speelplaats", "An", "nog 1 nodig"]);
  assert.deepEqual(text(per.rows[1]), ["An", 1]);
});

test("begeleiding: ingeplande uren per begeleider, en wat nog in te plannen is", () => {
  const plan: CarePlan = {
    items: [{ id: "k", staffId: "bert", label: "J.D.", classIds: ["1a"], sessions: 2, avoid: ["Wiskunde"], roomId: data.rooms[0].id }],
    slots: [{ itemId: "k", day: 1, period: 2 }],
  };
  const [sheet] = careSheets(data, plan);
  assert.deepEqual(text(sheet.rows[1]), ["Bert", "J.D.", "1A", "di", "3de", "10:20", "Wiskunde", data.rooms[0].name, "hele schooljaar"]);
  assert.equal(text(sheet.rows[2])[3], "nog 1 uur in te plannen");
  // Een begeleiding die maar een tijd loopt: de datums staan in de kolom Loopt.
  const [limited] = careSheets(data, { ...plan, items: [{ ...plan.items[0], from: "2027-02-01" }] });
  assert.equal(text(limited.rows[1])[8], "vanaf maandag 1 februari 2027");
});

test("vervangingen van een dag: lesuren en toezichten, de afwezigen apart, met logo en titel", () => {
  const day = {
    absences: [{ teacherId: "an", part: null, note: "Nascholing" }],
    substitutions: [{ lessonId: "wisk", period: 0, kind: "vervanger" as const, substituteId: "bert", note: "Taak" }],
    duties: [],
  };
  const plan: DutyPlan = { posts: [{ id: "spel", name: "Speelplaats", needed: 1, breaks: [] }], assignments: [{ day: 0, after: 1, postId: "spel", teacherIds: ["an"] }] };
  const sheets = substitutionSheets(data, placements, "2027-03-01", day, plan, { title: "Vervangingen Testschool" });
  const [subs, absent] = sheets;
  assert.match(String(text(subs.rows[1])[0]), /Vervangingen Testschool, maandag 1 maart 2027/i);
  assert.deepEqual(text(subs.rows[4]), ["1ste", "8:25", "Wiskunde", "1A", "Lokaal 1", "An", "Vervanger", "Bert", "Taak"]);
  assert.deepEqual(text(subs.rows[5]).slice(0, 7), ["Pauze na het 2de lesuur", "", "Toezicht Speelplaats", "", "", "An", "Nog niet geregeld"]);
  assert.deepEqual(text(absent.rows[4]), ["An", "de hele dag", "Nascholing"]);
  assert.ok(writeWorkbook(sheets).length > 1000, "de werkmap is te schrijven");
});

test("begeleiding naar Excel met een blad per leerling: begeleiding, stage en wat de leerling mist", () => {
  const plan: CarePlan = {
    items: [{ id: "k", staffId: "bert", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }],
    slots: [{ itemId: "k", day: 0, period: 0 }],
  };
  const sheets = careSheets(data, plan, undefined, { placements, stages: null, today: "2027-03-01" });
  assert.deepEqual(sheets.map((s) => s.name), ["Begeleiding", "Per leerling"]);
  const row = text(sheets[1].rows[1]);
  assert.deepEqual(row.slice(0, 4), ["J.D.", "1A", "Bert 1 keer per week", ""]);
  assert.match(String(row[4]), /^Wiskunde 1 van \d+ uur$/);
  assert.equal(careSheets(data, plan).length, 1, "zonder rooster geen blad per leerling");
});
