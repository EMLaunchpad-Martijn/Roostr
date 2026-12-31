import assert from "node:assert/strict";
import { test } from "node:test";
import type { SchoolData } from "./school-schema";
import { availabilityOf, cycleAvailability, cycleClassSlot, linePresses, sameSlot, toggleClosed } from "./school-edit";
import type { SchoolClass, Slot, Teacher } from "./types";


test("lessen overdragen aan een andere of een nieuwe leerkracht", async () => {
  const { transferLessons } = await import("./school-edit");
  const data = {
    grid: { days: ["Ma"], periods: ["1"], closed: [] },
    teachers: [
      { id: "an", name: "An", unavailable: [], wishes: [] },
      { id: "bert", name: "Bert", unavailable: [], wishes: [] },
    ],
    classes: [{ id: "1a", name: "1A", size: 20, titular_id: "an" }],
    rooms: [],
    lessons: [
      { id: "wis", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 4, room_type: "klas" },
      { id: "team", subject: "Project", teacher_ids: ["an", "bert"], class_ids: ["1a"], hours: 2, room_type: "klas" },
      { id: "ned", subject: "Nederlands", teacher_ids: ["bert"], class_ids: ["1a"], hours: 4, room_type: "klas" },
    ],
  } as SchoolData;
  const toBert = transferLessons(data, "an", { id: "bert" });
  assert.equal(toBert.moved, 2);
  assert.deepEqual(toBert.data.lessons.map((l) => l.teacher_ids), [["bert"], ["bert"], ["bert"]]);
  assert.equal(toBert.data.teachers.length, 2, "An blijft in de lijst");
  assert.equal(toBert.data.classes[0].titular_id, "bert", "de klastitularis gaat mee");

  const interim = transferLessons(data, "an", { name: " Mevr. Interim " }, true);
  assert.deepEqual(interim.data.teachers.map((t) => t.name), ["Bert", "Mevr. Interim"]);
  assert.deepEqual(interim.data.lessons.map((l) => l.teacher_ids), [[interim.toId], [interim.toId, "bert"], ["bert"]]);
  assert.deepEqual(interim.data.lessons.map((l) => l.id), ["wis", "team", "ned"], "het rooster blijft gelijk");
  assert.equal(interim.data.classes[0].titular_id, interim.toId);
});

test("een hele dag of een heel lesuur in één klik", () => {
  const teacher = { id: "t1", name: "Peeters", unavailable: [{ day: 0, period: 1 }], wishes: [{ slot: { day: 0, period: 2 }, weight: 3 }] } as unknown as Teacher;
  const monday = [0, 1, 2, 3].map((period) => ({ day: 0, period }));
  const order = ["vrij", "niet", "liever_niet"] as const;
  // Door elkaar: allemaal naar de tweede stand (niet beschikbaar).
  const first = linePresses(monday, (s) => availabilityOf(teacher, s), order);
  assert.equal(first?.target, "niet");
  const t1 = first!.presses.reduce(cycleAvailability, teacher);
  assert.deepEqual(monday.map((s) => availabilityOf(t1, s)), ["niet", "niet", "niet", "niet"]);
  // Allemaal gelijk: samen naar de volgende stand, en zo rond.
  const second = linePresses(monday, (s) => availabilityOf(t1, s), order);
  assert.equal(second?.target, "liever_niet");
  const t2 = second!.presses.reduce(cycleAvailability, t1);
  assert.deepEqual(monday.map((s) => availabilityOf(t2, s)), ["liever_niet", "liever_niet", "liever_niet", "liever_niet"]);
  const t3 = linePresses(monday, (s) => availabilityOf(t2, s), order)!.presses.reduce(cycleAvailability, t2);
  assert.deepEqual(monday.map((s) => availabilityOf(t3, s)), ["vrij", "vrij", "vrij", "vrij"]);
  assert.deepEqual(t3.unavailable, []);
  assert.deepEqual(t3.wishes, []);
  // Vakjes met een andere stand (bv. geen les) en een lege rij doen niet mee.
  assert.equal(linePresses(monday, () => "gesloten" as string, ["vrij", "niet"]), null);
  assert.equal(linePresses([], () => "vrij", ["vrij", "niet"]), null);
});

test("een hele dag van een klas en lesuren zonder les", () => {
  const cls = { id: "c1", name: "1A", unavailable: [{ day: 1, period: 0 }] } as unknown as SchoolClass;
  const stateOf = (c: SchoolClass) => (s: Slot) => (c.unavailable?.some((u) => sameSlot(u, s)) ? "weg" : c.wishes?.some((w) => sameSlot(w.slot, s)) ? "liever_niet" : "vrij");
  const tuesday = [0, 1, 2].map((period) => ({ day: 1, period }));
  const step = linePresses(tuesday, stateOf(cls), ["vrij", "weg", "liever_niet"]);
  assert.equal(step?.target, "weg");
  const next = step!.presses.reduce(cycleClassSlot, cls);
  assert.equal(next.unavailable?.length, 3);
  const data = { grid: { days: ["Maandag", "Dinsdag"], periods: ["1", "2"], closed: [] }, teachers: [], classes: [], rooms: [], lessons: [] } as unknown as SchoolData;
  const p2 = [0, 1].map((day) => ({ day, period: 1 }));
  const closed = linePresses(p2, (s) => (data.grid.closed.some((c) => sameSlot(c, s)) ? "gesloten" : "vrij"), ["vrij", "gesloten"])!.presses.reduce(toggleClosed, data);
  assert.deepEqual(closed.grid.closed, p2);
});
