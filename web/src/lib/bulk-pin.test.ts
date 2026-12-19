import assert from "node:assert/strict";
import { test } from "node:test";
import { pinState, placementsOfEntity } from "./bulk-pin";
import type { Placement } from "./types";

const school = {
  lessons: [
    { id: "wis", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
    { id: "fr", subject: "Frans", teacher_ids: ["bert"], class_ids: ["1a", "1b"], hours: 1, room_type: "klas" },
    { id: "lo", subject: "LO", teacher_ids: ["an", "bert"], class_ids: ["1b"], hours: 1, room_type: "turnzaal" },
  ],
} as Parameters<typeof placementsOfEntity>[0];
const rooster: Placement[] = [
  { lesson_id: "wis", day: 0, period: 0, room_id: "k1" },
  { lesson_id: "wis", day: 1, period: 0, room_id: "k1" },
  { lesson_id: "fr", day: 0, period: 1, room_id: "k2" },
  { lesson_id: "lo", day: 0, period: 2, room_id: "zaal" },
  { lesson_id: "weg", day: 0, period: 3, room_id: "k1" },
];

test("de lesuren van een klas, een leerkracht of een lokaal", () => {
  assert.equal(placementsOfEntity(school, rooster, "klas", "1a").length, 3);
  assert.equal(placementsOfEntity(school, rooster, "klas", "1b").length, 2, "Frans met 1A en 1B telt voor beide");
  assert.equal(placementsOfEntity(school, rooster, "leerkracht", "an").length, 3, "ook een les met twee leerkrachten");
  assert.deepEqual(placementsOfEntity(school, rooster, "lokaal", "k1").map((p) => p.lesson_id), ["wis", "wis"], "een les die niet meer bestaat, telt niet");
});

test("alle, enkele of geen lesuren vast", () => {
  const list = placementsOfEntity(school, rooster, "klas", "1a");
  assert.equal(pinState(list, () => true), "alle");
  assert.equal(pinState(list, (p) => p.lesson_id === "fr"), "enkele");
  assert.equal(pinState(list, () => false), "geen");
  assert.equal(pinState([], () => true), "geen");
});
