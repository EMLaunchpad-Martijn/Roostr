import assert from "node:assert/strict";
import { test } from "node:test";
import { dayShort, shownDay, todayIndex } from "./day-view";

const days = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"];

test("vandaag in de lesdagen van de school", () => {
  assert.equal(todayIndex(days, new Date(2026, 11, 17)), 3); // donderdag 17 december 2026
  assert.equal(todayIndex(days, new Date(2026, 11, 19)), null); // zaterdag
  assert.equal(todayIndex(["Dinsdag", "Donderdag"], new Date(2026, 11, 17)), 1);
  assert.equal(todayIndex(["Dag 1", "Dag 2"], new Date(2026, 11, 17)), null);
});

test("korte namen voor de dagen", () => {
  assert.deepEqual(days.map((_, i) => dayShort(days, i)), ["Ma", "Di", "Wo", "Do", "Vr"]);
  assert.deepEqual(["Dag 1", "Dag 2"].map((_, i, all) => dayShort(all, i)), ["Dag", "Dag"]);
});

test("welke dag een smal scherm toont", () => {
  assert.equal(shownDay(false, 2, 3, 5), null, "een breed scherm toont de hele week");
  assert.equal(shownDay(true, null, 3, 5), 3, "vandaag");
  assert.equal(shownDay(true, null, null, 5), 0, "in het weekend de eerste lesdag");
  assert.equal(shownDay(true, 1, 3, 5), 1, "de gekozen dag");
  assert.equal(shownDay(true, "week", 3, 5), null);
  assert.equal(shownDay(true, 4, null, 3), 0, "een dag die niet meer bestaat");
});
