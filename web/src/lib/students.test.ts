import assert from "node:assert/strict";
import { test } from "node:test";
import { sameStudent, type CarePlan } from "./care";
import { knownStudents, sameStudentWrittenOtherwise, studentKey } from "./students";
import type { StagePlan } from "./stages";

test("dezelfde initialen anders geschreven horen bij dezelfde leerling", () => {
  assert.equal(studentKey("C.D."), "cd");
  assert.equal(studentKey(" c. d "), "cd");
  assert.equal(studentKey("..."), "...");
  assert.ok(sameStudent({ label: "C.D.", classIds: ["1a"] }, { label: "cd", classIds: ["1a"] }));
  assert.ok(!sameStudent({ label: "C.D.", classIds: ["1a"] }, { label: "cd", classIds: ["1b"] }), "andere klas, andere leerling");
});

test("knownStudents geeft elke leerling één keer, zonder groepjes uit meer klassen", () => {
  const care: CarePlan = {
    items: [
      { id: "a", staffId: "k", label: "A.B.", classIds: ["1a"], sessions: 1, avoid: [] },
      { id: "b", staffId: "l", label: "AB", classIds: ["1a"], sessions: 1, avoid: [] },
      { id: "g", staffId: "l", label: "Groepje", classIds: ["1a", "1b"], sessions: 1, avoid: [] },
    ],
    slots: [],
    away: [{ id: "n", label: "E.F.", classId: "1b", slots: [{ day: 0, period: 0 }] }],
  };
  const stages = { placements: [{ label: "C.D.", classId: "1a" }, { label: "a.b.", classId: "1b" }] } as unknown as StagePlan;
  assert.deepEqual(knownStudents(care, stages), [
    { label: "A.B.", classId: "1a" },
    { label: "a.b.", classId: "1b" },
    { label: "C.D.", classId: "1a" },
    { label: "E.F.", classId: "1b" },
  ]);
  assert.deepEqual(knownStudents(null, stages, [{ label: "ab", classId: "1b" }]).map((s) => s.label), ["ab", "C.D."], "extra komt eerst");
  assert.deepEqual(knownStudents(null, null), []);
  const known = knownStudents(care, stages);
  assert.equal(sameStudentWrittenOtherwise(known, "AB", "1a"), "A.B.");
  assert.equal(sameStudentWrittenOtherwise(known, "A.B.", "1a"), undefined, "zelfde schrijfwijze");
  assert.equal(sameStudentWrittenOtherwise(known, "X.Y.", "1a"), undefined);
  assert.equal(sameStudentWrittenOtherwise(known, "CD", "1b"), undefined, "andere klas");
});
