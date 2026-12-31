import assert from "node:assert/strict";
import { test } from "node:test";
import { demoSchool } from "./demo";
import { applyWishes, cleanWishInput, sameAvailability, suggestTeacher, summarizeAvailability } from "./wishes";

const grid = demoSchool.grid;

test("wensen van een leerkracht worden opgeschoond", () => {
  const result = cleanWishInput(grid, {
    unavailable: [{ day: 0, period: 0 }, { day: 0, period: 0 }, { day: 2, period: 6 }, { day: 9, period: 0 }],
    wishes: [
      { slot: { day: 0, period: 0 }, weight: 5 }, // al "kan niet": vervalt
      { slot: { day: 4, period: 7 }, weight: 99 },
      { slot: { day: 4, period: 6 } },
    ],
    note: "  Ik werk op vrijdag elders.  ",
  });
  assert.ok(result.ok);
  // Dubbels, gesloten uren (woensdagnamiddag) en dagen die niet bestaan vallen weg.
  assert.deepEqual(result.value.unavailable, [{ day: 0, period: 0 }]);
  assert.deepEqual(result.value.wishes, [
    { slot: { day: 4, period: 7 }, weight: 10 },
    { slot: { day: 4, period: 6 }, weight: 3 },
  ]);
  assert.equal(result.value.note, "Ik werk op vrijdag elders.");
});

test("onleesbare of onredelijke wensen worden geweigerd", () => {
  assert.equal(cleanWishInput(grid, null).ok, false);
  assert.equal(cleanWishInput(grid, { unavailable: "alles", wishes: [] }).ok, false);
  assert.equal(cleanWishInput(grid, { unavailable: [{ day: "ma", period: 1 }], wishes: [] }).ok, false);
  const everything = grid.days.flatMap((_, day) => grid.periods.map((_, period) => ({ day, period })));
  const all = cleanWishInput(grid, { unavailable: everything, wishes: [] });
  assert.ok(!all.ok && /elk lesuur/.test(all.error));
});

test("wensen overnemen vervangt de beschikbaarheid van die ene leerkracht", () => {
  const { name: _name, ...data } = demoSchool;
  void _name;
  const teacher = data.teachers[1];
  const next = applyWishes(data, teacher.id, { unavailable: [{ day: 1, period: 1 }], wishes: [] });
  assert.ok(next);
  assert.deepEqual(next.teachers[1].unavailable, [{ day: 1, period: 1 }]);
  assert.deepEqual(next.teachers[0], data.teachers[0]);
  assert.equal(applyWishes(data, "bestaat-niet", { unavailable: [], wishes: [] }), null);
});

test("samenvatting en vergelijking van beschikbaarheid", () => {
  assert.equal(summarizeAvailability({ unavailable: [], wishes: [] }), "altijd beschikbaar");
  assert.equal(
    summarizeAvailability({ unavailable: [{ day: 0, period: 0 }], wishes: [{ slot: { day: 1, period: 0 }, weight: 3 }, { slot: { day: 1, period: 1 }, weight: 3 }] }),
    "1 lesuur niet beschikbaar, 2 liever niet",
  );
  const a = { unavailable: [{ day: 0, period: 0 }, { day: 1, period: 0 }], wishes: [] };
  const b = { unavailable: [{ day: 1, period: 0 }, { day: 0, period: 0 }], wishes: [] };
  assert.equal(sameAvailability(a, b), true);
  assert.equal(sameAvailability(a, { unavailable: [], wishes: [] }), false);
});

test("een lid koppelen aan de leerkracht met dezelfde naam", () => {
  const teachers = [
    { id: "peeters", name: "Mevr. Peeters" },
    { id: "janssens", name: "Dhr. Janssens" },
    { id: "an", name: "An De Smet" },
    { id: "bert", name: "Bert De Smet" },
  ];
  assert.equal(suggestTeacher("Katrien Peeters", teachers), "peeters");
  assert.equal(suggestTeacher("An De Smet", teachers), "an");
  assert.equal(suggestTeacher("Tom Leerkracht", teachers), null);
  // Twee collega's met dezelfde familienaam: niet gokken.
  assert.equal(suggestTeacher("Piet Maes", [{ id: "a", name: "Mevr. Maes" }, { id: "b", name: "Dhr. Maes" }]), null);
});
