import assert from "node:assert/strict";
import { test } from "node:test";
import { tutorialKind, tutorialSteps } from "./tutorial";

test("welke rondleiding bij welke rol", () => {
  assert.equal(tutorialKind([]), "nieuw");
  assert.equal(tutorialKind(["leerkracht"]), "collega");
  assert.equal(tutorialKind(["directie"]), "collega");
  assert.equal(tutorialKind(["leerkracht", "roostermaker"]), "roostermaker");
  assert.equal(tutorialKind(["beheerder"]), "roostermaker");
  assert.equal(tutorialKind(["leerkracht,roostermaker"]), "roostermaker");
});

test("korte stappen, en de eerste heet iedereen welkom", () => {
  for (const kind of ["nieuw", "roostermaker", "collega"] as const) {
    const steps = tutorialSteps(kind);
    assert.ok(steps.length >= 4 && steps.length <= 6, kind);
    assert.equal(steps[0].title, "Welkom bij Roostr");
    for (const s of steps) {
      assert.ok(s.title.length <= 50, s.title);
      assert.ok(s.text.length <= 320, `${kind}: ${s.title} is te lang (${s.text.length})`);
    }
    assert.equal(new Set(steps.map((s) => s.title)).size, steps.length, `${kind}: elke titel één keer`);
  }
  // De welkomsttekst noemt het juiste aantal stappen.
  assert.match(tutorialSteps("nieuw")[0].text, /zes korte stappen/);
  assert.match(tutorialSteps("roostermaker")[0].text, /vijf korte stappen/);
  assert.match(tutorialSteps("collega")[0].text, /vijf korte stappen/);
});
