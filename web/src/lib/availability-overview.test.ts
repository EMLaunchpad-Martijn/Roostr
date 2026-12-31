import assert from "node:assert/strict";
import { test } from "node:test";
import { availabilityOverview, tightSlots } from "./availability-overview";
import type { SchoolData } from "./school-schema";

const data = (): SchoolData =>
  ({
    grid: { days: ["Maandag", "Dinsdag"], periods: ["8.25", "9.15"], closed: [{ day: 1, period: 1 }] },
    teachers: [
      { id: "a", name: "Peeters", unavailable: [{ day: 0, period: 0 }], wishes: [{ slot: { day: 0, period: 1 }, weight: 3 }] },
      { id: "b", name: "Janssens", unavailable: [{ day: 0, period: 0 }], wishes: [{ slot: { day: 0, period: 0 }, weight: 3 }] },
      { id: "c", name: "Claes", unavailable: [], wishes: [] },
      { id: "z", name: "Begeleider", role: "begeleider", unavailable: [], wishes: [] },
      { id: "x", name: "Zonder lessen", unavailable: [{ day: 0, period: 1 }], wishes: [] },
    ],
    classes: [
      { id: "1a", name: "1A", size: 20 },
      { id: "1b", name: "1B", size: 20, unavailable: [{ day: 1, period: 0 }] },
    ],
    rooms: [],
    lessons: [
      { id: "l1", subject: "Wiskunde", teacher_ids: ["a"], class_ids: ["1a"], hours: 2 },
      { id: "l2", subject: "Frans", teacher_ids: ["b"], class_ids: ["1b"], hours: 2 },
      { id: "l3", subject: "LO", teacher_ids: ["c", "z"], class_ids: ["1a", "1b"], hours: 2 },
    ],
  }) as unknown as SchoolData;

test("per lesuur wie niet kan, wie liever niet, en of er genoeg leerkrachten zijn", () => {
  const o = availabilityOverview(data());
  const mon1 = o[0][0];
  assert.deepEqual(mon1.notAvailable.map((p) => p.name), ["Janssens", "Peeters"], "alfabetisch");
  assert.deepEqual(mon1.rather, [], "wie niet kan, staat niet ook bij liever niet");
  assert.equal(mon1.available, 1, "alleen wie lesgeeft telt, geen begeleider");
  assert.equal(mon1.classes, 2);
  assert.equal(mon1.tight, true);
  const mon2 = o[1][0];
  assert.deepEqual(mon2.rather.map((p) => p.id), ["a"]);
  assert.deepEqual(mon2.notAvailable, [], "wie geen lessen heeft, telt niet mee");
  assert.equal(mon2.tight, false);
  const tue1 = o[0][1];
  assert.equal(tue1.classes, 1, "1B is dan niet op school");
  const tue2 = o[1][1];
  assert.equal(tue2.closed, true);
  assert.equal(tue2.tight, false);
  assert.deepEqual(tightSlots(o).map((s) => s.slot), [{ day: 0, period: 0 }]);
});

test("zonder lessen telt iedereen behalve begeleiders", () => {
  const d = { ...data(), lessons: [] };
  const mon2 = availabilityOverview(d)[1][0];
  assert.deepEqual(mon2.notAvailable.map((p) => p.name), ["Zonder lessen"]);
  assert.equal(mon2.available, 3);
});
