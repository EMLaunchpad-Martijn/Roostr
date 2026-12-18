import assert from "node:assert/strict";
import { test } from "node:test";
import { clashAdvice, ruleAdvice, ruleTarget } from "./clash";
import type { RuleCheck, School } from "./types";

const school = {
  teachers: [{ id: "an" }],
  classes: [{ id: "1a" }],
  lessons: [{ id: "wis" }],
} as unknown as Pick<School, "teachers" | "classes" | "lessons">;

const rule = (code: string, ref: string, enough: boolean | null = null): RuleCheck => ({ code, message: code, refs: [ref], enough });

test("een botsende regel wijst naar de plaats in de gegevens waar je ze aanpast", () => {
  assert.deepEqual(ruleTarget(rule("regel_beschikbaarheid", "an"), school), { section: "leerkrachten", id: "an" });
  assert.deepEqual(ruleTarget(rule("regel_leerkracht_max_dagen", "an"), school), { section: "leerkrachten", id: "an" });
  assert.deepEqual(ruleTarget(rule("regel_klas_max_per_dag", "1a"), school), { section: "klassen", id: "1a" });
  assert.deepEqual(ruleTarget(rule("regel_max_per_dag", "wis"), school), { section: "lesopdrachten", id: "wis" });
  assert.deepEqual(ruleTarget(rule("regel_blokuur", "wis"), school), { section: "lesopdrachten", id: "wis" });
  // De campusregel hoort bij een leerkracht of bij een klas.
  assert.deepEqual(ruleTarget(rule("regel_campus", "an"), school), { section: "leerkrachten", id: "an" });
  assert.deepEqual(ruleTarget(rule("regel_campus", "1a"), school), { section: "klassen", id: "1a" });
  // Een vastgezette les maak je los in het rooster, niet in een tabel.
  assert.equal(ruleTarget(rule("regel_vastgezet", "wis"), school), null);
  // Wie intussen uit de gegevens verdween, heeft geen plaats meer.
  assert.equal(ruleTarget(rule("regel_beschikbaarheid", "weg"), school), null);
  assert.equal(ruleTarget({ code: "regel_beschikbaarheid", message: "", refs: [], enough: null }, school), null);
});

test("bij elke regel staat wat je eraan kan doen", () => {
  assert.match(ruleAdvice(rule("regel_beschikbaarheid", "an")), /meer lesuren beschikbaar/);
  assert.match(ruleAdvice(rule("regel_vastgezet", "wis")), /Maak deze les los/);
  assert.match(ruleAdvice(rule("regel_campus", "an")), /korte pauze/);
  assert.equal(ruleAdvice(rule("regel_nieuw", "x")), "Versoepel deze regel.");
});

test("het advies zegt of één regel loslaten volstaat", () => {
  const r = (enough: boolean | null) => rule("regel_beschikbaarheid", "an", enough);
  assert.equal(clashAdvice([r(true), r(true)]), "Eén van deze regels versoepelen volstaat. Kies welke, en bereken opnieuw.");
  assert.match(clashAdvice([r(true), r(false)]), /waar “loslaten volstaat” bij staat/);
  assert.match(clashAdvice([r(false), r(false)]), /^Eén regel versoepelen volstaat niet/);
  assert.equal(clashAdvice([r(null), r(false)]), "Versoepel één van deze regels en bereken opnieuw.");
  assert.equal(clashAdvice([r(true)]), "Versoepel deze regel en bereken opnieuw.");
  assert.match(clashAdvice([r(false)]), /^Ook zonder deze regel lukt het nog niet/);
});

test("een lokaal dat niet beschikbaar is: naar Lokalen, met het venster open", () => {
  const data = { teachers: [], classes: [], lessons: [], rooms: [{ id: "zaal", name: "Sporthal", type: "sport", capacity: 60 }] };
  const r = { code: "regel_lokaal_dicht", message: "Sporthal is niet beschikbaar op 2 lesuren", refs: ["zaal"], enough: true };
  assert.deepEqual(ruleTarget(r, data), { section: "lokalen", id: "zaal" });
  assert.match(ruleAdvice(r), /lokaal op meer lesuren beschikbaar/);
});
