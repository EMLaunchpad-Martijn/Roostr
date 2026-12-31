import assert from "node:assert/strict";
import { test } from "node:test";
import { firstSwappablePeriod, movesOfSwap, swapAnsweredText, swapAskedText, swapText, swapViews, type LessonSwap } from "./lesson-swaps";
import type { SchoolData } from "./school-schema";

const data = {
  teachers: [
    { id: "an", name: "An" },
    { id: "cas", name: "Cas" },
  ],
  classes: [{ id: "1a", name: "1A" }],
  lessons: [
    { id: "fr", subject: "Frans", teacher_ids: ["an"], class_ids: ["1a"] },
    { id: "ne", subject: "Nederlands", teacher_ids: ["cas"], class_ids: ["1a"] },
  ],
} as unknown as SchoolData;

const swap: LessonSwap = { id: "s1", date: "2027-01-04", fromTeacherId: "an", fromLessonId: "fr", fromPeriod: 1, toTeacherId: "cas", toLessonId: "ne", toPeriod: 3, status: "aanvaard" };
const moves = [
  { lessonId: "fr", from: 1, to: 3, swap: "ne" },
  { lessonId: "ne", from: 3, to: 1, swap: "fr" },
];

test("de teksten van een ruil", () => {
  assert.equal(swapText(data, swap), "Frans 1A (2de lesuur) met Nederlands (4de lesuur)");
  assert.match(swapAskedText("An", swap.date, swapText(data, swap)), /^An vraagt om te ruilen op maandag 4 januari 2027: Frans 1A/);
  assert.match(swapAnsweredText("Cas", swap.date, "x", true), /^Cas ruilt met je op/);
  assert.match(swapAnsweredText("Cas", swap.date, "x", false), /^Cas ruilt liever niet op/);
});

test("een aanvaarde ruil zonder haar verschuivingen heet teruggezet", () => {
  assert.equal(movesOfSwap(swap, [...moves, { lessonId: "fr", from: 0, to: 2 }]).length, 2);
  const [asAn] = swapViews(data, [swap], "an", () => moves);
  assert.deepEqual([asAn.status, asAn.incoming, asAn.otherName], ["aanvaard", false, "Cas"]);
  const [asCas] = swapViews(data, [swap], "cas", () => [moves[0]]);
  assert.deepEqual([asCas.status, asCas.incoming, asCas.otherName], ["ongedaan", true, "An"]);
});

test("vandaag ruil je alleen lesuren die nog niet begonnen zijn", () => {
  const periods = ["8.30", "9.20", "10.10", "11.00"];
  assert.equal(firstSwappablePeriod(periods, "2027-01-05", "2027-01-04", 600), 0);
  assert.equal(firstSwappablePeriod(periods, "2027-01-04", "2027-01-04", 8 * 60), 0);
  // 9.30: het 2de lesuur is begonnen, het 3de nog niet.
  assert.equal(firstSwappablePeriod(periods, "2027-01-04", "2027-01-04", 9 * 60 + 30), 2);
  assert.equal(firstSwappablePeriod(periods, "2027-01-04", "2027-01-04", 15 * 60), 4);
  assert.equal(firstSwappablePeriod(periods, "2027-01-03", "2027-01-04", 0), 4);
});
