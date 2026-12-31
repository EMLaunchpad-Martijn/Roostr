import assert from "node:assert/strict";
import { test } from "node:test";
import type { CarePlan } from "../care";
import type { SchoolData } from "../school-schema";
import type { Placement } from "../types";
import { dailySummary, resolveDate } from "./daily";

const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8:25", "9:15"], closed: [], lunch_after: 1, holidays: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
  ],
  classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
  rooms: [{ id: "r1", name: "A101", capacity: 20, type: "klas" }],
  lessons: [{ id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" }],
} as unknown as SchoolData;
const placements: Placement[] = [{ lesson_id: "wisk", day: 0, period: 1, room_id: "r1" }];

test("datums: vandaag, morgen, een ISO-datum of dag/maand", () => {
  assert.equal(resolveDate(undefined, "2027-03-01"), "2027-03-01");
  assert.equal(resolveDate("Morgen", "2027-03-01"), "2027-03-02");
  assert.equal(resolveDate("overmorgen", "2027-02-27"), "2027-03-01");
  assert.equal(resolveDate("2027-03-05", "2027-03-01"), "2027-03-05");
  assert.equal(resolveDate("5/3", "2027-03-01"), "2027-03-05");
  assert.equal(resolveDate("5/3/2028", "2027-03-01"), "2028-03-05");
  assert.equal(resolveDate("volgende week", "2027-03-01"), null);
  assert.equal(resolveDate("31/2", "2027-03-01"), null);
});

test("een dag voor de assistent: afwezigen, wat er gebeurt, begeleiding die vervalt, zonder opmerkingen", () => {
  const care: CarePlan = { items: [{ id: "k", staffId: "an", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }], slots: [{ itemId: "k", day: 0, period: 0 }] };
  const day = {
    absences: [{ teacherId: "an", part: null, note: "Ziek", self: true }],
    substitutions: [{ lessonId: "wisk", period: 1, kind: "vervanger" as const, substituteId: "bert", note: "Taak" }],
    duties: [],
  };
  const text = dailySummary(data, placements, "2027-03-01", day, null, care);
  assert.match(text, /^Maandag 1 maart 2027/);
  assert.match(text, /Afwezig: An \(de hele dag, zelf gemeld\)\./);
  assert.match(text, /Alles is geregeld\./);
  assert.match(text, /- 2de lesuur \(9:15\): 1A Wiskunde in A101, voor An: Vervangen door Bert/);
  assert.match(text, /Begeleiding die vervalt: 1\./);
  assert.ok(!text.includes("Ziek") && !text.includes("Taak"), "geen opmerkingen");
  assert.match(dailySummary(data, placements, "2027-03-01", { absences: [], substitutions: [] }, null, null), /niemand is afwezig/);
  const sport = { activities: [{ id: "s", name: "Sportdag", date: "2027-03-01", until: null, part: "voormiddag" as const, classIds: [], teacherIds: ["bert"] }] };
  assert.match(dailySummary(data, placements, "2027-03-01", { absences: [], substitutions: [] }, null, null, sport), /\nActiviteiten: Sportdag \(voormiddag; begeleiding: Bert\)\./);
  assert.match(dailySummary(data, placements, "2027-03-01", day, null, care, sport), /^Maandag 1 maart 2027\nActiviteiten: Sportdag/);
  assert.match(dailySummary(data, placements, "2027-03-06", { absences: [], substitutions: [] }, null, null), /geen les\. De eerstvolgende lesdag is maandag 8 maart 2027/);
});
