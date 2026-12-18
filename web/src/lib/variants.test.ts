import assert from "node:assert/strict";
import { test } from "node:test";
import type { Score } from "./types";
import { bestVariant, differenceWith, variantRows, variantWeights, variants } from "./variants";
import { defaultWeights } from "./weights";

const [evenwicht, klassen, leerkrachten] = variants;
const score = (part: Partial<Score>): Score => ({ penalty: 0, class_gaps: 0, class_late_starts: 0, teacher_gaps: 0, spread: 0, wishes_broken: 0, room_misses: 0, ...part });

test("een variant rekent met de voorkeuren van de school, met haar eigen regels zwaarder", () => {
  assert.deepEqual(variantWeights({}, evenwicht), { ...defaultWeights });
  assert.deepEqual(variantWeights({}, klassen), { ...defaultWeights, class_gap: 30, class_late_start: 24 });
  assert.deepEqual(variantWeights({}, leerkrachten), { ...defaultWeights, teacher_gap: 12, teacher_single_day: 16, teacher_free_half_day: 20, wish: 4, campus_trip: 20 });
  // De eigen keuze van de school is het vertrekpunt; 0 blijft 0 en 100 is het maximum.
  const own = { weights: { class_late_start: 0, class_gap: 40, wish: 5 } };
  assert.equal(variantWeights(own, klassen).class_late_start, 0);
  assert.equal(variantWeights(own, klassen).class_gap, 100);
  assert.equal(variantWeights(own, leerkrachten).wish, 20);
  assert.equal(variantWeights(own, evenwicht).class_gap, 40);
});

test("de tabel toont per regel het cijfer van elke variant en het laagste", () => {
  const rows = variantRows([
    score({ penalty: 15, wishes_broken: 5 }),
    score({ penalty: 15, wishes_broken: 5 }),
    score({ penalty: 40, class_late_starts: 5, spread: 2 }),
  ]);
  assert.deepEqual(
    rows.map((r) => r.key),
    ["penalty", "class_gaps", "class_late_starts", "teacher_gaps", "wishes_broken", "spread"],
    "regels zonder strafpunten blijven weg, behalve de vijf die iedereen verwacht",
  );
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.deepEqual(byKey.penalty.values, [15, 15, 40]);
  assert.equal(byKey.penalty.best, 15);
  assert.equal(byKey.wishes_broken.best, 0);
  assert.equal(byKey.class_gaps.best, null, "alles gelijk: niets om aan te duiden");
  assert.equal(byKey.spread.label, "Vak 2× op een dag");
});

test("een variant zonder rooster heeft geen cijfers en kan niet de beste zijn", () => {
  const rows = variantRows([null, score({ penalty: 8, teacher_gaps: 2 }), score({ penalty: 3, teacher_gaps: 1 })]);
  assert.deepEqual(rows[0].values, [null, 8, 3]);
  assert.equal(rows[0].best, 3);
  assert.equal(bestVariant([null, score({ penalty: 8 }), score({ penalty: 3 })]), 2);
  assert.equal(bestVariant([score({ penalty: 3 }), score({ penalty: 3 })]), 0, "bij gelijke stand de eerste");
  assert.equal(bestVariant([null, null]), null);
});

test("het verschil met de eerste variant telt lesuren op een andere plek of in een ander lokaal", () => {
  const a = [
    { lesson_id: "wis", day: 0, period: 0, room_id: "k1" },
    { lesson_id: "wis", day: 1, period: 0, room_id: "k1" },
    { lesson_id: "ned", day: 0, period: 1, room_id: "k1" },
  ];
  const b = [
    { lesson_id: "wis", day: 0, period: 0, room_id: "k1" },
    { lesson_id: "wis", day: 1, period: 1, room_id: "k1" },
    { lesson_id: "ned", day: 0, period: 1, room_id: "k2" },
  ];
  assert.equal(differenceWith(a, a), 0);
  assert.equal(differenceWith(a, b), 2);
});
