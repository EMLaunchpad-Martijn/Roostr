import assert from "node:assert/strict";
import { test } from "node:test";
import type { DutyPlan } from "./duties";
import { isScreenToken, newScreenToken, screenActivities, screenBoard } from "./screen";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8:25", "9:15", "10:20"], closed: [], breaks_after: [1], lunch_after: 2, holidays: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
  ],
  classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
  rooms: [{ id: "r1", name: "A101", capacity: 20, type: "klas" }],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
  ],
} as unknown as SchoolData;
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "wisk", day: 0, period: 2, room_id: "r1" },
];

test("het scherm: lessen en toezichten in de volgorde van de dag, zonder opmerkingen", () => {
  const plan: DutyPlan = { posts: [{ id: "sp", name: "speelplaats", needed: 1, breaks: [] }], assignments: [{ day: 0, after: 1, postId: "sp", teacherIds: ["an"] }] };
  const day = {
    absences: [{ teacherId: "an", part: null, note: "Ziek" }],
    substitutions: [{ lessonId: "wisk", period: 0, kind: "vervanger" as const, substituteId: "bert", note: "Taak in de map" }],
    duties: [{ postId: "sp", after: 1, substituteId: "bert" }],
  };
  const board = screenBoard(data, placements, "2027-03-01", day, plan);
  assert.deepEqual(board.absent, ["An"]);
  assert.deepEqual(
    board.rows.map((r) => [r.when, r.what, r.room, r.absent, r.status, r.who]),
    [
      ["1ste lesuur (8:25)", "1A Wiskunde", "A101", "An", "vervanger", "Bert"],
      ["Pauze na het 2de lesuur", "Toezicht speelplaats", "", "An", "toezicht", "Bert"],
      ["3de lesuur (10:20)", "1A Wiskunde", "A101", "An", "open", ""],
    ],
  );
  assert.ok(!JSON.stringify(board).includes("Ziek") && !JSON.stringify(board).includes("Taak"), "geen opmerkingen op het scherm");
});

test("een toezicht waarvoor niemand nodig is, staat er niet op", () => {
  const plan: DutyPlan = { posts: [{ id: "sp", name: "speelplaats", needed: 1, breaks: [] }], assignments: [{ day: 0, after: 1, postId: "sp", teacherIds: ["an"] }] };
  const day = { absences: [{ teacherId: "an", part: null, note: "" }], substitutions: [], duties: [{ postId: "sp", after: 1, substituteId: null }] };
  assert.equal(screenBoard(data, placements, "2027-03-01", day, plan).rows.filter((r) => r.what.startsWith("Toezicht")).length, 0);
});

test("de activiteiten van een dag: naam, dagdeel, klassen en begeleiders", () => {
  const plan = {
    activities: [
      { id: "s", name: "Sportdag", date: "2027-03-01", until: null, part: null, classIds: ["1a"], teacherIds: ["bert", "an"] },
      { id: "m", name: "Museum", date: "2027-02-26", until: "2027-03-02", part: null, classIds: [], teacherIds: [] },
      { id: "x", name: "Later", date: "2027-03-08", until: null, part: "namiddag" as const, classIds: ["1a"], teacherIds: [] },
    ],
  };
  assert.deepEqual(screenActivities(data, plan, "2027-03-01"), [
    { key: "m", name: "Museum", part: "hele dag", classes: "", companions: "" },
    { key: "s", name: "Sportdag", part: "hele dag", classes: "1A", companions: "An, Bert" },
  ]);
  assert.deepEqual(screenActivities(data, plan, "2027-03-08").map((a) => a.part), ["namiddag"]);
  assert.deepEqual(screenActivities(data, null, "2027-03-01"), []);
});

test("de sleutel voor de link is lang, willekeurig en herkenbaar", () => {
  const a = newScreenToken();
  assert.ok(isScreenToken(a));
  assert.notEqual(a, newScreenToken());
  assert.equal(isScreenToken("kort"), false);
  assert.equal(isScreenToken(`${a.slice(0, 31)}/`), false);
});
