import assert from "node:assert/strict";
import { test } from "node:test";
import { ago, brusselsHour, cancelledText, cleanPreference, clipText, inQuietHours, interimText, pushWanted, safeHref, substitutionText } from "./notifications";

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

test("welke pushberichten iemand wil: alleen bekende soorten", () => {
  assert.deepEqual(cleanPreference({ pushOff: ["rooster", "rooster", "onbekend", 3], quiet: true }), { pushOff: ["rooster"], quiet: true });
  assert.deepEqual(cleanPreference({ pushOff: [], quiet: false }), { pushOff: [], quiet: false });
  assert.equal(cleanPreference({ pushOff: "rooster", quiet: true }), null);
  assert.equal(cleanPreference({ pushOff: [] }), null);
  assert.equal(cleanPreference(null), null);
});

test("stille uren volgen de klok in België, ook in de zomer", () => {
  assert.equal(brusselsHour(new Date("2027-01-11T20:30:00Z")), 21, "winter: UTC+1");
  assert.equal(brusselsHour(new Date("2027-06-14T19:30:00Z")), 21, "zomer: UTC+2");
  assert.equal(inQuietHours(new Date("2027-01-11T19:59:00Z")), false, "20.59 u");
  assert.equal(inQuietHours(new Date("2027-01-11T20:00:00Z")), true, "21.00 u");
  assert.equal(inQuietHours(new Date("2027-01-12T05:59:00Z")), true, "6.59 u");
  assert.equal(inQuietHours(new Date("2027-01-12T06:00:00Z")), false, "7.00 u");
});

test("een pushbericht alleen voor de soorten die aanstaan, en niet tijdens de stille uren", () => {
  const night = new Date("2027-01-11T22:00:00Z");
  const day = new Date("2027-01-11T09:00:00Z");
  assert.equal(pushWanted(undefined, "rooster", night), true, "zonder voorkeur: alles");
  assert.equal(pushWanted({ pushOff: ["rooster"], quiet: false }, "rooster", day), false);
  assert.equal(pushWanted({ pushOff: ["rooster"], quiet: false }, "vervanging", night), true);
  assert.equal(pushWanted({ pushOff: [], quiet: true }, "vervanging", night), false);
  assert.equal(pushWanted({ pushOff: [], quiet: true }, "vervanging", day), true);
  assert.equal(pushWanted({ pushOff: ["vervanging"], quiet: true }, undefined, night), true, "een testbericht komt altijd");
});
