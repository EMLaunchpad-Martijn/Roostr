import assert from "node:assert/strict";
import { test } from "node:test";
import demo from "../data/demo-school.json";
import { currentSchoolYear, defaultChoices, newSchoolData } from "./new-school";

test("de standaardkeuze geeft dezelfde dagindeling als de demoschool, met de vakanties", () => {
  const data = newSchoolData(defaultChoices(2026));
  const { holidays, ...grid } = data.grid;
  assert.deepEqual(grid, demo.grid);
  assert.ok((holidays?.length ?? 0) >= 5);
  assert.ok(holidays?.some((h) => h.start.startsWith("2026-12") || h.start.startsWith("2026-11")));
  assert.deepEqual([data.classes, data.rooms, data.teachers, data.lessons], [[], [], [], []]);
});

test("zeven lesuren zonder vrije woensdagnamiddag en zonder vakanties", () => {
  const data = newSchoolData({ ...defaultChoices(2026), periods: 7, wednesdayAfternoonFree: false, holidaysYear: null });
  assert.deepEqual(data.grid.periods, ["8.25", "9.15", "10.20", "11.10", "12.55", "13.45", "14.45"]);
  assert.deepEqual(data.grid.closed, []);
  assert.deepEqual(data.grid.breaks_after, [1, 5]);
  assert.equal(data.grid.holidays, undefined);
});

test("tien lesuren: de woensdagnamiddag sluit tot het laatste lesuur", () => {
  const data = newSchoolData({ ...defaultChoices(2026), periods: 10 });
  assert.equal(data.grid.periods.at(-1), "17.15");
  assert.deepEqual(
    data.grid.closed.map((s) => s.period),
    [4, 5, 6, 7, 8, 9],
  );
});

test("klassen met elk een eigen klaslokaal, dubbele namen één keer", () => {
  const data = newSchoolData({ ...defaultChoices(2026), classes: "1A, 1B\n2A; 1a" });
  assert.deepEqual(
    data.classes.map((c) => c.name),
    ["1A", "1B", "2A"],
  );
  assert.deepEqual(
    data.rooms.map((r) => r.name),
    ["Lokaal 1A", "Lokaal 1B", "Lokaal 2A"],
  );
  assert.equal(data.classes[0].home_room_id, data.rooms[0].id);
  const bare = newSchoolData({ ...defaultChoices(2026), classes: "1A", roomPerClass: false });
  assert.equal(bare.rooms.length, 0);
});

test("het schooljaar begint voor de voorbereiding in augustus", () => {
  assert.equal(currentSchoolYear("2026-12-22"), 2026);
  assert.equal(currentSchoolYear("2027-05-10"), 2026);
  assert.equal(currentSchoolYear("2027-08-16"), 2027);
});
