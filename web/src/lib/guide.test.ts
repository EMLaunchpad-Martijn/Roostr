import assert from "node:assert/strict";
import { test } from "node:test";
import { currentStep, guideSteps, nextSteps, stageHint, type GuideInput } from "./guide";
import type { SchoolData } from "./school-schema";

const base: GuideInput = { lessons: 0, rooms: 0, dirty: false, issues: null, hasRoster: false, conflicts: 0, savedVersions: 0, published: false, requireApproval: false };
const at = (over: Partial<GuideInput>) => {
  const steps = guideSteps({ ...base, ...over });
  return { key: currentStep(steps)?.key ?? null, done: steps.filter((s) => s.done).length, text: currentStep(steps)?.text ?? "" };
};

test("van een lege school tot een gepubliceerd rooster", () => {
  assert.deepEqual([at({}).key, at({}).done], ["gegevens", 0]);
  assert.match(at({}).text, /Begin bij Gegevens met de lessentabel/);
  assert.match(at({ classes: 3 }).text, /Je klassen staan er/);
  assert.match(at({ lessons: 12 }).text, /nog geen lokalen/);
  assert.match(at({ lessons: 12, rooms: 4, dirty: true }).text, /Bewaar je wijzigingen/);
  const data = { lessons: 12, rooms: 4 };
  assert.equal(at({ ...data }).key, "nakijken");
  assert.match(at({ ...data }).text, /kijkt de gegevens na/);
  assert.match(at({ ...data, issues: 2 }).text, /2 problemen/);
  assert.equal(at({ ...data, issues: 0 }).key, "rooster");
  assert.match(at({ ...data, issues: 0, hasRoster: true, conflicts: 1 }).text, /nog 1 regel/);
  assert.equal(at({ ...data, issues: 0, hasRoster: true }).key, "bewaren");
  assert.equal(at({ ...data, issues: 0, hasRoster: true, savedVersions: 1 }).key, "publiceren");
  assert.match(at({ ...data, issues: 0, savedVersions: 1, requireApproval: true }).text, /goedkeuring van de directie/);
  assert.deepEqual(at({ ...data, issues: 0, savedVersions: 1, published: true }), { key: null, done: 5, text: "" });
});

test("een stap is pas klaar als de vorige dat zijn", () => {
  // Een bewaarde versie, maar de gegevens hebben intussen een probleem: terug naar nakijken.
  assert.deepEqual([at({ lessons: 12, rooms: 4, issues: 1, savedVersions: 2 }).key, at({ lessons: 12, rooms: 4, issues: 1, savedVersions: 2 }).done], ["nakijken", 1]);
  // Een bewaarde versie telt als gemaakt rooster, ook als er nu een rooster met een botsing openstaat.
  assert.equal(at({ lessons: 12, rooms: 4, issues: 0, hasRoster: true, conflicts: 3, savedVersions: 1 }).key, "publiceren");
  // Na publiceren blijft de gids rond, ook met onbewaarde wijzigingen.
  assert.equal(at({ lessons: 12, rooms: 4, dirty: true, published: true }).key, null);
});

test("na het publiceren: team en toezichten, begeleiding alleen met therapeuten of begeleiders", () => {
  const none = { linkedTeachers: 0, dutyAssignments: 0, careItems: 0, hasCareStaff: false };
  assert.deepEqual(nextSteps(none).map((s) => s.key), ["team", "toezichten"]);
  assert.deepEqual(nextSteps({ ...none, hasCareStaff: true }).map((s) => s.key), ["team", "toezichten", "begeleiding"]);
  const done = nextSteps({ linkedTeachers: 3, dutyAssignments: 12, careItems: 2, hasCareStaff: true });
  assert.ok(done.every((s) => s.done));
  assert.deepEqual(nextSteps({ ...none, careItems: 1 }).map((s) => [s.key, s.done]), [["team", false], ["toezichten", false], ["begeleiding", true]]);
});

test("stages als stap na het publiceren: met een teken van stage of met stages", () => {
  const none = { linkedTeachers: 0, dutyAssignments: 0, careItems: 0, hasCareStaff: false };
  assert.ok(!nextSteps(none).some((s) => s.key === "stages"));
  assert.deepEqual(nextSteps({ ...none, hasStageHint: true }).at(-1), { ...nextSteps({ ...none, hasStageHint: true }).at(-1)!, key: "stages", done: false, path: "/stages" });
  assert.equal(nextSteps({ ...none, stagePlacements: 2 }).at(-1)?.done, true);
  // Het teken: een vak "Stage", of een klas die een hele lesdag (zonder de gesloten uren) niet op school is.
  const grid = { days: ["ma", "di"], periods: ["1", "2", "3"], closed: [{ day: 1, period: 2 }] };
  const school = (extra: Partial<SchoolData>) => ({ grid, lessons: [], classes: [], ...extra }) as unknown as SchoolData;
  assert.equal(stageHint(school({ lessons: [{ subject: "Stage", class_ids: [] }] as unknown as SchoolData["lessons"] })), true);
  const klas = (unavailable: { day: number; period: number }[]) => [{ id: "k", name: "3VZ", size: 8, unavailable }];
  assert.equal(stageHint(school({ classes: klas([{ day: 1, period: 0 }, { day: 1, period: 1 }]) })), true);
  assert.equal(stageHint(school({ classes: klas([{ day: 0, period: 0 }, { day: 0, period: 1 }]) })), false, "een deel van de dag (zwemmen) telt niet");
  assert.equal(stageHint(school({})), false);
});
