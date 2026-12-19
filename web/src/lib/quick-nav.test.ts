import assert from "node:assert/strict";
import { test } from "node:test";
import { entityItems, normalize, pageItems, parseShow, searchQuick, cleanHiddenPages, visiblePages } from "./quick-nav";

const data = {
  classes: [
    { id: "c1", name: "1A" },
    { id: "c2", name: "1B" },
    { id: "c3", name: "2VZ" },
  ],
  teachers: [
    { id: "t1", name: "Mevr. Peeters" },
    { id: "t2", name: "Dhr. Janssens" },
    { id: "t3", name: "Mevr. Desmet-Hélène" },
  ],
  rooms: [
    { id: "r1", name: "Turnzaal" },
    { id: "r2", name: "Lokaal 1A" },
  ],
};
const items = [...entityItems("s1", data), ...pageItems("s1")];

test("zoeken zonder hoofdletters, accenten of punten", () => {
  assert.equal(normalize("Mevr. Desmet-Hélène"), "mevr desmet helene");
  assert.equal(searchQuick(items, "helene")[0].label, "Mevr. Desmet-Hélène");
  assert.equal(searchQuick(items, "mevr peet")[0].label, "Mevr. Peeters");
});

test("een exacte naam komt eerst, ook voor een lokaal dat die naam bevat", () => {
  const found = searchQuick(items, "1a");
  assert.equal(found[0].label, "1A");
  assert.equal(found[0].href, "/scholen/s1?toon=klas:c1");
  assert.ok(found.some((i) => i.label === "Lokaal 1A"));
  assert.ok(!found.some((i) => i.label === "1B"));
});

test("pagina's vind je ook met andere woorden, en uitleg staat bij de hulp", () => {
  assert.equal(searchQuick(items, "vervang")[0].href, "/scholen/s1/vervangingen");
  assert.equal(searchQuick(items, "ziek")[0].href, "/scholen/s1/vervangingen", "via een ander woord");
  assert.ok(searchQuick(items, "kine").some((i) => i.href === "/scholen/s1/begeleiding"));
  const help = searchQuick(items, "untis").find((i) => i.kind === "hulp");
  assert.ok(help, "uitleg over Untis");
  assert.match(help.href, /^\/hulp\?school=s1#/);
});

test("zonder zoekwoord de pagina's, en nooit meer dan gevraagd", () => {
  assert.equal(searchQuick(items, "  ")[0].label, "Rooster");
  assert.ok(searchQuick(items, "").every((i) => i.kind === "pagina"));
  assert.equal(searchQuick(items, "e", 3).length, 3);
  assert.deepEqual(searchQuick(items, "xyzzy"), []);
});

test("?toon= opent alleen een klas, leerkracht of lokaal dat bestaat", () => {
  assert.deepEqual(parseShow("leerkracht:t2", data), { view: "leerkracht", id: "t2" });
  assert.deepEqual(parseShow("lokaal:r1", data), { view: "lokaal", id: "r1" });
  assert.equal(parseShow("leerkracht:c1", data), null, "c1 is een klas");
  assert.equal(parseShow("leerling:x", data), null);
  assert.equal(parseShow("klas", data), null);
  assert.equal(parseShow(["klas:c1"], data), null);
  assert.equal(parseShow(undefined, data), null);
});

test("onderdelen uit de bovenbalk halen: alleen wat weg mag, en de pagina waar je bent blijft", () => {
  assert.deepEqual(cleanHiddenPages(["stages", "rooster", "examens", "stages", 3, "onzin"]), ["stages", "examens"]);
  assert.deepEqual(cleanHiddenPages(null), []);
  const keys = (hidden: string[], active?: string) => visiblePages(hidden, active).map((p) => p.key);
  assert.ok(!keys(["stages", "examens"]).includes("stages"));
  assert.ok(keys(["stages"], "stages").includes("stages"), "wie op Stages is, ziet het nog");
  assert.ok(keys(["rooster", "vervangingen"]).includes("rooster") && keys(["vervangingen"]).includes("vervangingen"), "vaste onderdelen blijven");
});
