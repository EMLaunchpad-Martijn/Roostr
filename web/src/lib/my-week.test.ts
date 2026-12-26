import assert from "node:assert/strict";
import { test } from "node:test";
import type { DayEntry, MyDay } from "./my-day";
import { shiftWeeks, weekRangeText, weekSummaryText } from "./my-week";

const entry = (kind: DayEntry["kind"], status: DayEntry["status"] = "gewoon"): DayEntry => ({ key: Math.random().toString(), at: 0, when: "", kind, title: "", place: "", status, note: "" });
const day = (entries: DayEntry[], absence = false): MyDay => ({ closed: null, absence: absence ? { teacherId: "t1", part: null, note: "" } : null, entries });

test("een week verder of terug", () => {
  assert.equal(shiftWeeks("2027-01-11", 1), "2027-01-18");
  assert.equal(shiftWeeks("2027-01-04", -1), "2026-12-28");
  assert.equal(shiftWeeks("geen datum", 1), "geen datum");
});

test("de week in woorden, ook over een maand of jaar heen", () => {
  assert.equal(weekRangeText(["2027-01-11", "2027-01-12", "2027-01-15"]), "11 tot 15 januari 2027");
  assert.equal(weekRangeText(["2027-03-29", "2027-04-02"]), "29 maart tot 2 april 2027");
  assert.equal(weekRangeText(["2026-12-28", "2027-01-01"]), "28 december 2026 tot 1 januari 2027");
  assert.equal(weekRangeText(["2027-01-11"]), "11 januari 2027");
  assert.equal(weekRangeText([]), "");
});

test("één zin over de week", () => {
  const closed: MyDay = { closed: "Kerstvakantie: geen les.", absence: null, entries: [] };
  assert.equal(weekSummaryText([closed, null]), "Deze week is er geen les.");
  assert.equal(weekSummaryText([day([entry("les"), entry("les")]), closed]), "Deze week: 2 lessen.");
  assert.equal(weekSummaryText([day([entry("les")])], "Volgende week"), "Volgende week: 1 les.");
  assert.equal(weekSummaryText([closed], "Volgende week"), "Volgende week is er geen les.");
  assert.equal(
    weekSummaryText([day([entry("les"), entry("overname"), entry("les", "vervalt")]), day([entry("les", "vervalt")], true)]),
    "Deze week: 2 lessen, 1 overname, 2 onderdelen vallen weg en 1 dag afwezig.",
  );
  assert.equal(weekSummaryText([day([entry("toezicht")])]), "Deze week: 0 lessen.");
});
