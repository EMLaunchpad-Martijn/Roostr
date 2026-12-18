import assert from "node:assert/strict";
import { test } from "node:test";
import type { SchoolData } from "./school-schema";


test("lessen overdragen aan een andere of een nieuwe leerkracht", async () => {
  const { transferLessons } = await import("./school-edit");
  const data = {
    grid: { days: ["Ma"], periods: ["1"], closed: [] },
    teachers: [
      { id: "an", name: "An", unavailable: [], wishes: [] },
      { id: "bert", name: "Bert", unavailable: [], wishes: [] },
    ],
    classes: [{ id: "1a", name: "1A", size: 20, titular_id: "an" }],
    rooms: [],
    lessons: [
      { id: "wis", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 4, room_type: "klas" },
      { id: "team", subject: "Project", teacher_ids: ["an", "bert"], class_ids: ["1a"], hours: 2, room_type: "klas" },
      { id: "ned", subject: "Nederlands", teacher_ids: ["bert"], class_ids: ["1a"], hours: 4, room_type: "klas" },
    ],
  } as SchoolData;
  const toBert = transferLessons(data, "an", { id: "bert" });
  assert.equal(toBert.moved, 2);
  assert.deepEqual(toBert.data.lessons.map((l) => l.teacher_ids), [["bert"], ["bert"], ["bert"]]);
  assert.equal(toBert.data.teachers.length, 2, "An blijft in de lijst");
  assert.equal(toBert.data.classes[0].titular_id, "bert", "de klastitularis gaat mee");

  const interim = transferLessons(data, "an", { name: " Mevr. Interim " }, true);
  assert.deepEqual(interim.data.teachers.map((t) => t.name), ["Bert", "Mevr. Interim"]);
  assert.deepEqual(interim.data.lessons.map((l) => l.teacher_ids), [[interim.toId], [interim.toId, "bert"], ["bert"]]);
  assert.deepEqual(interim.data.lessons.map((l) => l.id), ["wis", "team", "ned"], "het rooster blijft gelijk");
  assert.equal(interim.data.classes[0].titular_id, interim.toId);
});
