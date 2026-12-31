import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "./fixtures/solver-parity.json";
import { scoreOf } from "./schedule-check";
import { parseSchoolData, type SchoolData } from "./school-schema";
import type { Placement, Score } from "./types";
import { defaultWeights, ownWeights, weightRules, weightsOf, weightWord, withWeight } from "./weights";

type Case = { name: string; school: SchoolData; placements: Placement[]; score: Score };
const fixtures = cases as unknown as Case[];
const usual = fixtures.find((c) => c.name === "blokuren")!;
const own = fixtures.find((c) => c.name === "eigen gewichten")!;

test("zonder eigen keuze gelden de standaardgewichten van de solver", () => {
  assert.deepEqual(weightsOf({}), defaultWeights);
  assert.deepEqual(weightsOf({ weights: null }), defaultWeights);
  assert.deepEqual(ownWeights({}), []);
  // Elke regel heeft een naam en uitleg voor het scherm.
  assert.deepEqual(weightRules.map((r) => r.key).sort(), Object.keys(defaultWeights).sort());
  for (const rule of weightRules) assert.ok(rule.name && /\.$/.test(rule.hint), rule.key);
});

test("een eigen gewicht wordt alleen bewaard als het afwijkt van de standaard", () => {
  let school: { weights?: Partial<typeof defaultWeights> | null; lessons: string[] } = { lessons: ["x"] };
  school = withWeight(school, "teacher_gap", 10);
  assert.deepEqual(school, { lessons: ["x"], weights: { teacher_gap: 10 } });
  school = withWeight(school, "spread", 0);
  assert.deepEqual(weightsOf(school), { ...defaultWeights, teacher_gap: 10, spread: 0 });
  assert.deepEqual(
    ownWeights(school).map((o) => [o.rule.key, o.value, o.usual]),
    [
      ["teacher_gap", 10, 3],
      ["spread", 0, 2],
    ],
  );
  // Terug naar de standaard: de eigen keuze verdwijnt, en daarna het hele veld.
  school = withWeight(school, "teacher_gap", 3);
  assert.deepEqual(school.weights, { spread: 0 });
  school = withWeight(school, "spread", 2);
  assert.ok(!("weights" in school));
  // Buiten de grenzen wordt bijgestuurd.
  const blank: { weights?: Partial<typeof defaultWeights> | null } = {};
  assert.equal(withWeight(blank, "wish", 500).weights!.wish, 100);
  assert.equal(withWeight(blank, "wish", -4).weights!.wish, 0);
  assert.equal(withWeight(blank, "wish", 2.6).weights!.wish, 3);
});

test("in woorden hoe zwaar een regel weegt", () => {
  assert.equal(weightWord("class_gap", 10), "standaard");
  assert.equal(weightWord("class_gap", 0), "telt niet mee");
  assert.equal(weightWord("class_gap", 20), "zwaarder dan standaard");
  assert.equal(weightWord("class_gap", 4), "lichter dan standaard");
});

test("de score telt met de gewichten van de school, net als de solver", () => {
  assert.deepEqual(own.school.weights, { class_late_start: 3, teacher_gap: 10, spread: 7, wish: 5, lesson_same_period: 2, titular_first: 4 });
  assert.deepEqual(scoreOf(own.school, own.placements), own.score);
  // Hetzelfde rooster met de standaardgewichten krijgt andere strafpunten, dezelfde tellingen; alleen "een vak
  // elke dag op hetzelfde lesuur" en "de dag begint bij de klastitularis" tellen standaard niet mee en staan dan op 0.
  const { weights: _own, ...plain } = own.school;
  void _own;
  const counted = scoreOf(plain, own.placements);
  assert.ok((own.score.period_changes ?? 0) > 0);
  assert.equal(counted.period_changes, 0);
  assert.ok((own.score.titular_misses ?? 0) > 0);
  assert.equal(counted.titular_misses, 0);
  const counts = (s: typeof own.score) => ({ ...s, penalty: 0, period_changes: 0, titular_misses: 0 });
  assert.deepEqual(counts(counted), counts(own.score));
  assert.notEqual(counted.penalty, own.score.penalty);
  // Dezelfde school zonder eigen gewichten kreeg van de solver een ander beste rooster.
  assert.notDeepEqual({ ...usual.score, penalty: 0 }, { ...own.score, penalty: 0 });
});

test("gewichten in de gegevens worden nagekeken", () => {
  assert.ok(parseSchoolData(own.school).ok);
  assert.ok(parseSchoolData({ ...usual.school, weights: null }).ok);
  const tooHigh = parseSchoolData({ ...usual.school, weights: { wish: 101 } });
  assert.ok(!tooHigh.ok && /^Voorkeuren: /.test(tooHigh.error), JSON.stringify(tooHigh));
  assert.ok(!parseSchoolData({ ...usual.school, weights: { wish: -1 } }).ok);
  assert.ok(!parseSchoolData({ ...usual.school, weights: { wish: 1.5 } }).ok);
  // Een onbekende regel wordt niet bewaard.
  const odd = parseSchoolData({ ...usual.school, weights: { wish: 2, stability: 50 } });
  assert.ok(odd.ok && JSON.stringify(odd.data.weights) === JSON.stringify({ wish: 2 }));
});
