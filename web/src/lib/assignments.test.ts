import assert from "node:assert/strict";
import { test } from "node:test";
import { assignmentSheets, assignments, loadLabel } from "./assignments";
import type { CarePlan } from "./care";
import type { DutyPlan } from "./duties";
import type { SchoolData } from "./school-schema";

const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8.30", "9.20", "10.25", "13.00"], closed: [{ day: 2, period: 3 }], holidays: [] },
  teachers: [
    { id: "an", name: "Juf An", unavailable: [], wishes: [], target_hours: 6 },
    { id: "bert", name: "Meester Bert", unavailable: [], wishes: [], target_hours: 2 },
    { id: "kim", name: "Kim", unavailable: [], wishes: [], role: "begeleider" },
  ],
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [{ day: 4, period: 3 }] },
    { id: "1b", name: "1B", size: 8, unavailable: [] },
  ],
  rooms: [],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an", "kim"], class_ids: ["1a"], hours: 4, room_type: "klas" },
    { id: "fra", subject: "Frans", teacher_ids: ["an"], class_ids: ["1a", "1b"], hours: 2, room_type: "klas", week: "A" },
    { id: "frb", subject: "Frans", teacher_ids: ["an"], class_ids: ["1b"], hours: 1, room_type: "klas", week: "B" },
    { id: "rkg", subject: "Godsdienst", teacher_ids: ["bert"], class_ids: ["1a", "1b"], hours: 2, room_type: "klas", cluster: "LBV" },
    { id: "ncz", subject: "Zedenleer", teacher_ids: [], class_ids: ["1a", "1b"], hours: 2, room_type: "klas", cluster: "LBV" },
    { id: "lo", subject: "LO", teacher_ids: ["bert"], class_ids: ["1b"], hours: 1, room_type: "sport" },
  ],
} as unknown as SchoolData;
const duties = { posts: [], assignments: [{ day: 0, after: 1, postId: "p", teacherIds: ["an", "bert"] }, { day: 1, after: 1, postId: "p", teacherIds: ["an"] }] } as unknown as DutyPlan;
const care = { items: [{ id: "c", staffId: "kim", label: "JD", classIds: ["1a"], sessions: 3 }], slots: [] } as unknown as CarePlan;

test("per leerkracht: lessen (drukste week), opdracht, toezichten en begeleiding", () => {
  const a = assignments(data, duties, care);
  assert.deepEqual(
    a.teachers.map((t) => [t.name, t.role, t.hours, t.target, t.state, t.duties, t.care, loadLabel(t)]),
    [
      ["Juf An", "", 6, 6, "ok", 2, 0, "juist"],
      ["Kim", "Begeleider", 4, null, null, 0, 3, ""],
      ["Meester Bert", "", 3, 2, "over", 1, 0, "1 te veel"],
    ],
  );
  assert.deepEqual(a.teachers[0].lessons, [
    { subject: "Frans", classes: "1A, 1B", hours: 2, week: "A", together: "" },
    { subject: "Frans", classes: "1B", hours: 1, week: "B", together: "" },
    { subject: "Wiskunde", classes: "1A", hours: 4, week: null, together: "Kim" },
  ]);
  assert.deepEqual(a.totals, { hours: 13, target: 8, over: 1, under: 0, withoutTeacher: 2 });
});

test("per klas: lesuren met een cluster één keer, lesuren op school en vakken zonder leerkracht", () => {
  const a = assignments(data, null, null);
  assert.deepEqual(
    a.classes.map((c) => [c.name, c.hours, c.open, c.withoutTeacher]),
    [
      ["1A", 8, 18, ["Zedenleer"]],
      ["1B", 5, 19, ["Zedenleer"]],
    ],
  );
});

test("naar Excel: een rij per les, de totalen op de eerste rij van de leerkracht", () => {
  const [perTeacher, perClass] = assignmentSheets(assignments(data, duties, care));
  assert.deepEqual(perTeacher.rows[1], ["Juf An", "Frans", "1A, 1B", 2, "A", null, 6, 6, 2, null]);
  assert.deepEqual(perTeacher.rows[2], [null, "Frans", "1B", 1, "B", null, null, null, null, null]);
  assert.deepEqual(perClass.rows[1], ["1A", 8, 18, "Zedenleer"]);
});
