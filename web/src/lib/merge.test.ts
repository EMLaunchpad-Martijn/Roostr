import assert from "node:assert/strict";
import { test } from "node:test";
import { conflictTitle, conflictValue, mergeSchoolData } from "./merge";
import type { SchoolData } from "./school-schema";

const base = {
  grid: { days: ["ma", "di"], periods: ["8.30", "9.20"], closed: [], holidays: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 9, unavailable: [] },
  ],
  rooms: [{ id: "r1", name: "A101", capacity: 20, type: "klas" }],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 4, room_type: "klas" },
    { id: "ned", subject: "Nederlands", teacher_ids: ["bert"], class_ids: ["1b"], hours: 5, room_type: "klas" },
  ],
} as unknown as SchoolData;

const copy = () => structuredClone(base);

test("geen wijzigingen: hetzelfde", () => {
  const r = mergeSchoolData(base, copy(), copy());
  assert.deepEqual(r.conflicts, []);
  assert.deepEqual(r.data, base);
});

test("elk aan een ander item: beide wijzigingen blijven", () => {
  const mine = copy();
  mine.lessons[0].hours = 3;
  mine.teachers.push({ id: "cas", name: "Cas", unavailable: [], wishes: [] });
  const theirs = copy();
  theirs.lessons[1].hours = 6;
  theirs.rooms.push({ id: "r2", name: "A102", capacity: 24, type: "klas" });
  const r = mergeSchoolData(base, mine, theirs);
  assert.deepEqual(r.conflicts, []);
  assert.equal(r.data.lessons.find((l) => l.id === "wisk")!.hours, 3);
  assert.equal(r.data.lessons.find((l) => l.id === "ned")!.hours, 6);
  assert.deepEqual(r.data.teachers.map((t) => t.id), ["an", "bert", "cas"]);
  assert.deepEqual(r.data.rooms.map((x) => x.id), ["r1", "r2"]);
});

test("elk een ander veld van hetzelfde item: geen botsing", () => {
  const mine = copy();
  mine.teachers[0].max_periods_per_day = 6;
  const theirs = copy();
  theirs.teachers[0].name = "An Peeters";
  const r = mergeSchoolData(base, mine, theirs);
  assert.deepEqual(r.conflicts, []);
  assert.equal(r.data.teachers[0].name, "An Peeters");
  assert.equal(r.data.teachers[0].max_periods_per_day, 6);
});

test("hetzelfde veld anders: botsing, standaard jouw versie, of die van de collega", () => {
  const mine = copy();
  mine.lessons[0].hours = 3;
  const theirs = copy();
  theirs.lessons[0].hours = 5;
  const r = mergeSchoolData(base, mine, theirs);
  assert.equal(r.conflicts.length, 1);
  assert.equal(r.conflicts[0].key, "lessons:wisk:hours");
  assert.equal(r.data.lessons[0].hours, 3);
  assert.equal(conflictTitle(r.conflicts[0], r.data), "Lesopdracht Wiskunde (1A): lesuren");
  assert.equal(conflictValue(r.conflicts[0], "mine", r.data), "3");
  assert.equal(conflictValue(r.conflicts[0], "theirs", r.data), "5");
  const chosen = mergeSchoolData(base, mine, theirs, new Set(["lessons:wisk:hours"]));
  assert.equal(chosen.data.lessons[0].hours, 5);
});

test("allebei dezelfde wijziging: geen botsing", () => {
  const mine = copy();
  mine.lessons[0].hours = 2;
  const theirs = copy();
  theirs.lessons[0].hours = 2;
  assert.deepEqual(mergeSchoolData(base, mine, theirs).conflicts, []);
});

test("de collega verwijderde, jij liet staan: weg", () => {
  const theirs = copy();
  theirs.teachers = theirs.teachers.filter((t) => t.id !== "bert");
  const r = mergeSchoolData(base, copy(), theirs);
  assert.deepEqual(r.conflicts, []);
  assert.deepEqual(r.data.teachers.map((t) => t.id), ["an"]);
  // De les van Bert blijft, zonder leerkracht.
  assert.deepEqual(r.data.lessons.find((l) => l.id === "ned")!.teacher_ids, []);
  assert.equal(r.repairs.length, 1);
});

test("verwijderd tegenover gewijzigd: botsing, het gewijzigde blijft tenzij je anders kiest", () => {
  const mine = copy();
  mine.lessons[1].hours = 4;
  const theirs = copy();
  theirs.lessons = theirs.lessons.filter((l) => l.id !== "ned");
  const r = mergeSchoolData(base, mine, theirs);
  assert.equal(r.conflicts.length, 1);
  assert.equal(conflictValue(r.conflicts[0], "theirs", r.data), "verwijderd");
  assert.equal(conflictTitle(r.conflicts[0], r.data), "Lesopdracht Nederlands (1B)");
  assert.ok(r.data.lessons.some((l) => l.id === "ned"));
  const chosen = mergeSchoolData(base, mine, theirs, new Set([r.conflicts[0].key]));
  assert.ok(!chosen.data.lessons.some((l) => l.id === "ned"));
});

test("een klas die weg is, neemt haar lesopdrachten mee", () => {
  const mine = copy();
  mine.lessons.push({ id: "fr", subject: "Frans", teacher_ids: [], class_ids: ["1b"], hours: 2, room_type: "klas" });
  const theirs = copy();
  theirs.classes = theirs.classes.filter((c) => c.id !== "1b");
  theirs.lessons = theirs.lessons.filter((l) => l.id !== "ned");
  const r = mergeSchoolData(base, mine, theirs);
  assert.deepEqual(r.data.lessons.map((l) => l.id), ["wisk"]);
  assert.match(r.repairs.join(), /1 lesopdracht weg/);
});

test("nieuwe items komen op de plaats waar jij ze zette", () => {
  const mine = copy();
  mine.classes.splice(1, 0, { id: "1c", name: "1C", size: 5, unavailable: [] });
  const theirs = copy();
  theirs.classes.unshift({ id: "1z", name: "1Z", size: 5, unavailable: [] });
  const r = mergeSchoolData(base, mine, theirs);
  assert.deepEqual(r.data.classes.map((c) => c.id), ["1z", "1a", "1c", "1b"]);
});

test("dagindeling en vakanties apart", () => {
  const mine = copy();
  mine.grid.periods = ["8.30", "9.20", "10.10"];
  const theirs = copy();
  theirs.grid.holidays = [{ name: "Kerst", start: "2026-12-21", end: "2027-01-01" }];
  const r = mergeSchoolData(base, mine, theirs);
  assert.deepEqual(r.conflicts, []);
  assert.equal(r.data.grid.periods.length, 3);
  assert.equal(r.data.grid.holidays!.length, 1);

  const mine2 = copy();
  mine2.grid.days = ["ma"];
  const theirs2 = copy();
  theirs2.grid.days = ["ma", "di", "wo"];
  const r2 = mergeSchoolData(base, mine2, theirs2);
  assert.equal(r2.conflicts.length, 1);
  assert.equal(conflictTitle(r2.conflicts[0], r2.data), "De dagindeling");
  assert.deepEqual(mergeSchoolData(base, mine2, theirs2, new Set([r2.conflicts[0].key])).data.grid.days, ["ma", "di", "wo"]);
});

test("een vast lokaal dat de collega verwijderde, valt weg", () => {
  const mine = copy();
  mine.classes[0].home_room_id = "r1";
  const theirs = copy();
  theirs.rooms = [];
  const r = mergeSchoolData(base, mine, theirs);
  assert.equal(r.data.classes[0].home_room_id, null);
  assert.match(r.repairs.join(), /lokaal/);
});

test("een andere volgorde van de sleutels (zoals uit de database) is geen wijziging", () => {
  const reorder = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(reorder) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, reorder(v)])) : x;
  const theirs = reorder(copy()) as SchoolData;
  theirs.rooms.push({ id: "r2", name: "A102", capacity: 24, type: "klas" });
  const mine = copy();
  mine.grid.closed = [{ day: 1, period: 1 }];
  const r = mergeSchoolData(base, mine, theirs);
  assert.deepEqual(r.conflicts, []);
  assert.equal(r.data.rooms.length, 2);
  assert.equal(r.data.grid.closed.length, 1);
});
