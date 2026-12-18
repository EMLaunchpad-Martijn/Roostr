import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanAbout, cleanComment, nextStatus, notedLessons, publishable, publishBlocker, statusAfterReplaced, type ScheduleStatus } from "./approval";
import { can } from "./permissions";

const all: ScheduleStatus[] = ["concept", "ter_goedkeuring", "goedgekeurd", "afgekeurd", "gepubliceerd"];

test("goedkeuring vragen kan voor een concept of een afgekeurde versie", () => {
  assert.deepEqual(all.map((s) => nextStatus(s, "vragen")), ["ter_goedkeuring", null, null, "ter_goedkeuring", null]);
  assert.deepEqual(all.map((s) => nextStatus(s, "intrekken")), [null, "concept", null, null, null]);
});

test("goedkeuren kan alleen als erom gevraagd is; afkeuren ook nog na een goedkeuring", () => {
  assert.deepEqual(all.map((s) => nextStatus(s, "goedkeuren")), [null, "goedgekeurd", null, null, null]);
  assert.deepEqual(all.map((s) => nextStatus(s, "afkeuren")), [null, "afgekeurd", "afgekeurd", null, null]);
});

test("publiceren: zonder verplichte goedkeuring altijd, met alleen na een akkoord", () => {
  assert.deepEqual(all.map((s) => publishable(s, false)), [true, true, true, true, false]);
  assert.deepEqual(all.map((s) => publishable(s, true)), [false, false, true, false, false]);
  assert.equal(publishBlocker("goedgekeurd", true), null);
  assert.equal(publishBlocker("concept", false), null);
  assert.equal(publishBlocker("gepubliceerd", true), null);
  assert.match(publishBlocker("concept", true) ?? "", /Vraag eerst goedkeuring/);
  assert.match(publishBlocker("ter_goedkeuring", true) ?? "", /wacht nog/);
  assert.match(publishBlocker("afgekeurd", true) ?? "", /afgekeurd/);
});

test("een vervangen gepubliceerde versie houdt haar goedkeuring", () => {
  assert.equal(statusAfterReplaced(true), "goedgekeurd");
  assert.equal(statusAfterReplaced(false), "concept");
});

test("opmerkingen worden opgeschoond en begrensd", () => {
  assert.equal(cleanComment("  Graag LO niet op vrijdag.\r\n\r\n\r\n\r\nDank!  "), "Graag LO niet op vrijdag.\n\nDank!");
  assert.equal(cleanComment("   "), null);
  assert.equal(cleanComment("x".repeat(1001)), null);
  assert.equal(cleanComment(12), null);
  assert.equal(cleanComment("a\u0000b\u0007c"), "abc");
  assert.deepEqual(cleanAbout({ view: "klas", id: "k1", extra: 1 }), { view: "klas", id: "k1" });
  assert.equal(cleanAbout({ view: "school", id: "k1" }), null);
  assert.equal(cleanAbout({ view: "klas", id: "" }), null);
  assert.equal(cleanAbout(null), null);
});

test("een opmerking bij één les: de les wordt nagekeken en geteld", () => {
  const lesson = { lesson_id: "wis-1a", day: 0, period: 1 };
  assert.deepEqual(cleanAbout({ view: "klas", id: "k1", lesson: { ...lesson, room_id: "a101" } }), { view: "klas", id: "k1", lesson });
  // Een les die niet klopt valt weg; de opmerking blijft bij het weekrooster.
  assert.deepEqual(cleanAbout({ view: "klas", id: "k1", lesson: { ...lesson, day: 9 } }), { view: "klas", id: "k1" });
  assert.deepEqual(cleanAbout({ view: "klas", id: "k1", lesson: { ...lesson, period: 1.5 } }), { view: "klas", id: "k1" });
  assert.deepEqual(cleanAbout({ view: "klas", id: "k1", lesson: { ...lesson, lesson_id: "" } }), { view: "klas", id: "k1" });
  assert.deepEqual(cleanAbout({ view: "klas", id: "k1", lesson: "wis-1a" }), { view: "klas", id: "k1" });
  assert.equal(cleanAbout({ lesson }), null);

  const noted = notedLessons([
    { about: { view: "klas", id: "k1", lesson } },
    { about: { view: "leerkracht", id: "t1", lesson } },
    { about: { view: "klas", id: "k1" } },
    { about: null },
    { about: { view: "klas", id: "k1", lesson: { ...lesson, period: 2 } } },
  ]);
  assert.deepEqual([...noted], [["wis-1a@0-1", 2], ["wis-1a@0-2", 1]]);
});

test("directie en beheerder keuren goed, de roostermaker en de leerkracht niet", () => {
  assert.ok(can("directie", "rooster", "goedkeuren"));
  assert.ok(can("beheerder", "rooster", "goedkeuren"));
  assert.ok(!can("roostermaker", "rooster", "goedkeuren"));
  assert.ok(!can("leerkracht", "rooster", "goedkeuren"));
});

test("een gepland rooster: geldt vanaf zijn datum, en kan niet opnieuw gepland worden", async () => {
  const { plannable, publishable, scheduleOn } = await import("./approval");
  const list = [
    { id: "oud", status: "gepubliceerd" as const, validFrom: null },
    { id: "nieuw", status: "gepland" as const, validFrom: "2027-02-22" },
    { id: "ander", status: "concept" as const, validFrom: null },
  ];
  assert.equal(scheduleOn(list, "2027-02-19")?.id, "oud");
  assert.equal(scheduleOn(list, "2027-02-22")?.id, "nieuw");
  assert.equal(scheduleOn(list, "2027-03-01")?.id, "nieuw");
  assert.equal(scheduleOn([list[2]], "2027-03-01"), null);
  assert.equal(plannable("concept", false), true);
  assert.equal(plannable("concept", true), false);
  assert.equal(plannable("goedgekeurd", true), true);
  assert.equal(plannable("gepland", false), false);
  assert.equal(plannable("gepubliceerd", false), false);
  // Een gepland rooster kan wel meteen gepubliceerd worden.
  assert.equal(publishable("gepland", true), true);
});
