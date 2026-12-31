import assert from "node:assert/strict";
import { test } from "node:test";
import type { CarePlan } from "./care";
import { careChangeNotes } from "./care-notes";

const data = {
  grid: { days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"] },
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["bert"], class_ids: ["1a"], hours: 4 },
    { id: "ned", subject: "Nederlands", teacher_ids: ["an"], class_ids: ["1a", "1b"], hours: 4 },
  ],
  classes: [
    { id: "1a", name: "1A", titular_id: "an" },
    { id: "1b", name: "1B", titular_id: null },
  ],
} as never;
const item = (id: string, staffId: string, label: string, classIds = ["1a"]) => ({ id, staffId, label, classIds, sessions: 1, avoid: [] });

test("meldingen bij een andere begeleiding: de begeleider ziet de uren, de titularis het aantal leerlingen, nooit initialen", () => {
  const before: CarePlan = {
    items: [item("k1", "kine", "J.D."), item("k2", "kine", "K.L.", ["1b"]), item("k3", "logo", "M.N.")],
    slots: [
      { itemId: "k1", day: 0, period: 1 },
      { itemId: "k2", day: 1, period: 0 },
      { itemId: "k3", day: 2, period: 2 },
    ],
  };
  const after: CarePlan = {
    ...before,
    slots: [
      { itemId: "k1", day: 2, period: 3 },
      { itemId: "k2", day: 1, period: 0 },
      { itemId: "k3", day: 2, period: 2 },
    ],
  };
  const notes = careChangeNotes(data, before, after);
  assert.deepEqual([...notes.keys()].sort(), ["an", "kine"]);
  assert.equal(notes.get("kine"), "Je begeleiding verandert: erbij woensdag 4de lesuur (1A); weg maandag 2de lesuur (1A). Kijk bij Begeleiding.");
  assert.equal(notes.get("an"), "De begeleiding van een leerling uit 1A verandert. Kijk bij Begeleiding.");
  for (const text of notes.values()) assert.ok(!/J\.D\.|K\.L\.|M\.N\./.test(text), text);
  // Niets veranderd: geen meldingen.
  assert.equal(careChangeNotes(data, before, before).size, 0);
  // Een nieuwe begeleiding zonder uren telt nog niet; weg met uren wel.
  assert.equal(careChangeNotes(data, before, { ...before, items: [...before.items, item("k4", "logo", "P.Q.")] }).size, 0);
  const removed = careChangeNotes(data, before, { items: before.items.filter((i) => i.id !== "k3"), slots: before.slots.filter((s) => s.itemId !== "k3") });
  assert.equal(removed.get("logo"), "Je begeleiding verandert: weg woensdag 3de lesuur (1A). Kijk bij Begeleiding.");
  assert.equal(removed.get("an"), "De begeleiding van een leerling uit 1A verandert. Kijk bij Begeleiding.");
  // Een andere begeleider: beide krijgen een melding.
  const moved = careChangeNotes(data, before, { ...before, items: before.items.map((i) => (i.id === "k3" ? { ...i, staffId: "kine" } : i)) });
  assert.equal(moved.get("logo"), "Je begeleiding verandert: weg woensdag 3de lesuur (1A). Kijk bij Begeleiding.");
  assert.equal(moved.get("kine"), "Je begeleiding verandert: erbij woensdag 3de lesuur (1A). Kijk bij Begeleiding.");
  // Alleen de periode: de uren blijven, de begeleider hoort het toch.
  const period = careChangeNotes(data, before, { ...before, items: before.items.map((i) => (i.id === "k1" ? { ...i, until: "2027-06-30" } : i)) });
  assert.equal(period.get("kine"), "Je begeleiding werd aangepast. Kijk bij Begeleiding.");
  // Veel uren: een telling.
  const many = careChangeNotes(data, { items: [], slots: [] }, { items: [item("k1", "kine", "J.D.")], slots: [0, 1, 2, 3, 4].map((day) => ({ itemId: "k1", day, period: 0 })) });
  assert.equal(many.get("kine"), "Je begeleiding verandert: 5 lesuren erbij. Kijk bij Begeleiding.");
});

test("een klastitularis die zelf begeleidt, krijgt één melding met beide", () => {
  const before: CarePlan = { items: [item("k1", "an", "J.D."), item("k2", "kine", "J.D.")], slots: [{ itemId: "k1", day: 0, period: 0 }, { itemId: "k2", day: 0, period: 1 }] };
  const after: CarePlan = { ...before, slots: [{ itemId: "k1", day: 0, period: 2 }, { itemId: "k2", day: 0, period: 3 }] };
  const notes = careChangeNotes(data, before, after);
  assert.equal(notes.get("an"), "Je begeleiding verandert: erbij maandag 3de lesuur (1A); weg maandag 1ste lesuur (1A). De begeleiding van een leerling uit 1A verandert. Kijk bij Begeleiding.");
});

test("wie les geeft op het lesuur, hoort dat een leerling voortaan (of niet meer) bij begeleiding is", () => {
  const placements = [
    { lesson_id: "wisk", day: 0, period: 1, room_id: "r" },
    { lesson_id: "wisk", day: 2, period: 3, room_id: "r" },
    { lesson_id: "ned", day: 1, period: 0, room_id: "r" },
  ];
  const before: CarePlan = { items: [item("k1", "kine", "J.D.")], slots: [{ itemId: "k1", day: 0, period: 1 }] };
  const after: CarePlan = { items: [item("k1", "kine", "J.D.")], slots: [{ itemId: "k1", day: 2, period: 3 }] };
  const notes = careChangeNotes(data, before, after, placements);
  assert.equal(notes.get("bert"), "Een leerling is voortaan bij begeleiding tijdens je les: woensdag 4de lesuur (Wiskunde 1A). Niet meer bij begeleiding tijdens je les: maandag 2de lesuur (Wiskunde 1A). Kijk bij Begeleiding.");
  // Een groepje uit 1B tijdens Nederlands (1A en 1B samen): de leerkracht hoort het, met de klas van de leerling.
  const group = careChangeNotes(data, { items: [], slots: [] }, { items: [item("k2", "kine", "K.L.", ["1b"])], slots: [{ itemId: "k2", day: 1, period: 0 }] }, placements);
  assert.equal(group.get("an"), "Een leerling is voortaan bij begeleiding tijdens je les: dinsdag 1ste lesuur (Nederlands 1B). Kijk bij Begeleiding.");
  // Begeleiding in de klas: de leerling mist niets.
  const inClass = careChangeNotes(data, { items: [], slots: [] }, { items: [{ ...item("k3", "kine", "M.N."), inClass: true }], slots: [{ itemId: "k3", day: 0, period: 1 }] }, placements);
  assert.equal(inClass.get("bert"), undefined);
});
