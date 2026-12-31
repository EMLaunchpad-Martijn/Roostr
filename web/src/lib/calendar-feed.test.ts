import assert from "node:assert/strict";
import { test } from "node:test";
import { entryTimes, feedEvents, isFeedToken, newFeedToken } from "./calendar-feed";
import type { MyDay } from "./my-day";

const grid = { periods: ["8:25", "9:15", "10:20", "11:10", "12:55"], lunch_after: 3 };

test("de tijden van een les, een pauze, een toezicht voor de eerste les en een dagdeel", () => {
  assert.deepEqual(entryTimes(grid, { at: 0, when: "1ste lesuur", kind: "les" }), { start: "08:25", end: "09:15" });
  assert.deepEqual(entryTimes(grid, { at: 4, when: "3de lesuur", kind: "les" }), { start: "10:20", end: "11:10" });
  // Pauze na het 2de lesuur: van 10.05 (einde, 50 minuten) tot 10.20.
  assert.deepEqual(entryTimes(grid, { at: 3, when: "Pauze", kind: "toezicht" }), { start: "10:05", end: "10:20" });
  assert.deepEqual(entryTimes(grid, { at: -1, when: "Voor de eerste les", kind: "toezicht" }), { start: "08:10", end: "08:25" });
  assert.deepEqual(entryTimes(grid, { at: 20, when: "16.00 tot 16.20", kind: "klassenraad" }), { start: "16:00", end: "16:20" });
  assert.deepEqual(entryTimes(grid, { at: 0, when: "voormiddag", kind: "examen" }), { start: "08:25", end: "12:00" });
  assert.deepEqual(entryTimes(grid, { at: 10, when: "namiddag", kind: "activiteit" }), { start: "12:55", end: "13:45" });
  assert.equal(entryTimes(grid, { at: -2, when: "hele dag", kind: "activiteit" }), null);
});

test("de afspraken: vaste id per dag, wat wegvalt staat er met 'Valt weg' voor", () => {
  const day: MyDay = {
    closed: null,
    absence: null,
    entries: [
      { key: "les:wisk@0", at: 0, when: "1ste lesuur", kind: "les", title: "Wiskunde 1A", place: "A101", status: "vervalt", note: "Uitstap" },
      { key: "overname:frans@1", at: 2, when: "2de lesuur", kind: "overname", title: "Vervanging: Frans 1B", place: "A102", status: "erbij", note: "Opdracht: blz 12" },
      { key: "activiteit:s", at: -2, when: "hele dag", kind: "activiteit", title: "Sportdag", place: "", status: "gewoon", note: "" },
    ],
  };
  const events = feedEvents({ grid } as never, [{ date: "2027-03-01", day }], "an");
  assert.deepEqual(
    events.map((e) => [e.uid, e.start, e.end, e.summary, e.location ?? "", e.description ?? ""]),
    [
      ["an-2027-03-01-les-wisk-0", "08:25", "09:15", "Valt weg: Wiskunde 1A", "A101", "1ste lesuur\nUitstap"],
      ["an-2027-03-01-overname-frans-1", "09:15", "10:05", "Vervanging: Frans 1B", "A102", "2de lesuur\nOpdracht: blz 12"],
      ["an-2027-03-01-activiteit-s", "", "", "Sportdag", "", "hele dag"],
    ],
  );
  assert.ok(isFeedToken(newFeedToken()));
  assert.equal(isFeedToken("kort"), false);
});
