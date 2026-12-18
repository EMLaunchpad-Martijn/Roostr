import assert from "node:assert/strict";
import { test } from "node:test";
import { ago, cancelledText, clipText, interimText, safeHref, substitutionText } from "./notifications";

test("de tekst van een melding is kort en zonder overbodige witruimte", () => {
  assert.equal(clipText("  een\n  korte   tekst "), "een korte tekst");
  const long = clipText("x".repeat(400));
  assert.equal(long.length, 300);
  assert.ok(long.endsWith("…"));
  assert.equal(
    substitutionText("maandag 4 januari", ["1ste lesuur: Frans in 1A", "2de lesuur: Frans in 1B", "4de lesuur: toezicht", "6de lesuur: LO in 2A"]),
    "Je vervangt op maandag 4 januari: 1ste lesuur: Frans in 1A; 2de lesuur: Frans in 1B; 4de lesuur: toezicht en nog 1.",
  );
});

test("een melding linkt alleen binnen de eigen school", () => {
  assert.equal(safeHref("s1", "/scholen/s1/mijn-dag?datum=2027-01-04"), "/scholen/s1/mijn-dag?datum=2027-01-04");
  assert.equal(safeHref("s1", "/scholen/s1"), "/scholen/s1");
  assert.equal(safeHref("s1", "/scholen/s10/team"), "/scholen/s1");
  assert.equal(safeHref("s1", "https://voorbeeld.be"), "/scholen/s1");
});

test("hoe lang geleden", () => {
  const now = new Date("2027-01-04T10:00:00Z");
  assert.equal(ago(new Date("2027-01-04T09:59:40Z"), now), "zonet");
  assert.equal(ago(new Date("2027-01-04T09:48:00Z"), now), "12 min. geleden");
  assert.equal(ago(new Date("2027-01-04T07:00:00Z"), now), "3 u geleden");
  assert.equal(ago(new Date("2027-01-03T07:00:00Z"), now), "gisteren");
  assert.equal(ago(new Date("2026-12-20T07:00:00Z"), now), "20 december");
});

test("een melding voor de interim noemt de collega en de periode", () => {
  assert.equal(interimText("Dhr. Peeters", "maandag 8 maart", "vrijdag 26 maart"), "Je bent interim voor Dhr. Peeters, van maandag 8 maart tot en met vrijdag 26 maart: je neemt de lessen en toezichten over.");
});

test("een vervanging die wegvalt, in één zin", () => {
  assert.equal(cancelledText("op maandag 8 maart", ["2de lesuur: Frans 1A"]), "Je vervanging op maandag 8 maart valt weg: 2de lesuur: Frans 1A.");
  assert.equal(cancelledText("van maandag 8 tot en met vrijdag 12 maart", ["a", "b", "c", "d"]), "Je vervangingen van maandag 8 tot en met vrijdag 12 maart vallen weg: a; b; c en nog 1.");
});
