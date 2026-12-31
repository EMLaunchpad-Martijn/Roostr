import assert from "node:assert/strict";
import { test } from "node:test";
import { demoSchool } from "./demo";
import { parseSchoolData, type SchoolData } from "./school-schema";
import {
  addMissingRooms,
  autoPlan,
  checkSitePlan,
  kindForRoom,
  linkByName,
  roomSpots,
  roomsNotOnPlan,
  roomUse,
  siteBounds,
  type SitePlan,
} from "./site-plan";
import { templateFor } from "./site-templates";
import type { Room } from "./types";

const { name: _name, ...demoData } = demoSchool;
void _name;
const data = demoData as SchoolData;

const extra: Room[] = [
  { id: "v1", name: "Atelier verpakking", type: "techniek", capacity: 12 },
  { id: "k1", name: "Leskeuken", type: "keuken", capacity: 12 },
  { id: "s1", name: "Serre", type: "tuinbouw", capacity: 12 },
];

function overlaps(plan: SitePlan): string[] {
  const out: string[] = [];
  for (const b of plan.buildings)
    for (const f of b.floors)
      f.places.forEach((p, i) =>
        f.places.slice(i + 1).forEach((q) => {
          if (p.x < q.x + q.w && p.x + p.w > q.x && p.z < q.z + q.d && p.z + p.d > q.z) out.push(`${b.name} ${f.level}: ${p.label} / ${q.label}`);
        }),
      );
  return out;
}

const inside = (plan: SitePlan) =>
  plan.buildings.every((b) => b.floors.every((f) => f.places.every((p) => p.x >= 0 && p.z >= 0 && p.x + p.w <= b.w + 1e-9 && p.z + p.d <= b.d + 1e-9)));

test("een schets uit de lokalen zet elk lokaal één keer op de plattegrond", () => {
  const plan = autoPlan(data.rooms);
  assert.equal(roomsNotOnPlan(plan, data.rooms).length, 0);
  assert.equal(checkSitePlan(plan, data.rooms), null);
  assert.deepEqual(overlaps(plan), []);
  assert.ok(inside(plan));
  // De sporthal staat in een eigen gebouw.
  const sport = data.rooms.find((r) => r.type === "sport")!;
  assert.equal(roomSpots(plan).get(sport.id)!.building.name, "Sporthal");
});

test("veel lokalen: het hoofdgebouw krijgt verdiepingen, nooit meer dan drie", () => {
  const rooms: Room[] = Array.from({ length: 70 }, (_, i) => ({ id: `r${i}`, name: `Lokaal ${i + 1}`, type: "klas", capacity: 25 }));
  const plan = autoPlan(rooms);
  const main = plan.buildings[0];
  assert.ok(main.floors.length > 1 && main.floors.length <= 3);
  assert.equal(roomsNotOnPlan(plan, rooms).length, 0);
  assert.deepEqual(overlaps(plan), []);
});

test("met campussen: per campus eigen gebouwen", () => {
  const rooms: Room[] = [
    { id: "a", name: "N1", type: "klas", capacity: 20, campus: "Noord" },
    { id: "b", name: "Z1", type: "klas", capacity: 20, campus: "Zuid" },
  ];
  const plan = autoPlan(rooms);
  assert.deepEqual(plan.buildings.map((b) => b.campus).sort(), ["Noord", "Zuid"]);
  assert.ok(siteBounds(plan, "Noord").w > 0);
});

test("het model van BuSO Woudlucht herkent de school en geeft herkenbare lokalen hun vaste plaats", () => {
  assert.equal(templateFor("BuSO Woudlucht")?.key, "woudlucht");
  assert.equal(templateFor("Campus Woudlucht Heverlee")?.key, "woudlucht");
  assert.equal(templateFor("Demoschool De Linde"), undefined);

  const rooms = [...data.rooms, ...extra];
  const plan = templateFor("BuSO Woudlucht")!.build(rooms);
  const spots = roomSpots(plan);
  assert.equal(roomsNotOnPlan(plan, rooms).length, 0);
  assert.equal(checkSitePlan(plan, rooms), null);
  assert.deepEqual(overlaps(plan), []);
  assert.ok(inside(plan));
  assert.equal(spots.get("v1")!.place.label, "Atelier verpakking");
  assert.equal(spots.get("v1")!.building.name, "Ateliers");
  assert.equal(spots.get("k1")!.building.name, "Ateliers");
  assert.equal(spots.get("s1")!.building.name, "Serres");
  // Gewone klassen (A101 bevat "klas" maar is geen las-atelier) komen in een klaslokaal.
  const a101 = rooms.find((r) => r.name === "A101")!;
  assert.notEqual(spots.get(a101.id)!.building.name, "Ateliers");
  // Het secretariaat staat er altijd, ook zonder lokaal in de gegevens.
  assert.ok(plan.buildings.some((b) => b.floors.some((f) => f.places.some((p) => p.label === "Secretariaat"))));
});

test("het model van BuSO Woudlucht past ook voor een school met veel lokalen", () => {
  const rooms: Room[] = Array.from({ length: 45 }, (_, i) => ({ id: `r${i}`, name: `K${i + 1}`, type: "klas", capacity: 12 }));
  const plan = templateFor("woudlucht")!.build(rooms);
  assert.equal(roomsNotOnPlan(plan, rooms).length, 0);
  assert.deepEqual(overlaps(plan), []);
});

test("bewaren: de plattegrond gaat mee, een verwijderd lokaal valt eraf, dubbel koppelen mag niet", () => {
  const plan = autoPlan(data.rooms);
  const ok = parseSchoolData({ ...data, site: plan });
  assert.ok(ok.ok);
  assert.ok(ok.ok && ok.data.site && ok.data.site.buildings.length === plan.buildings.length);

  const gone = data.rooms[0];
  const fewer = parseSchoolData({ ...data, rooms: data.rooms.slice(1), lessons: data.lessons.map((l) => ({ ...l, room_ids: l.room_ids?.filter((r) => r !== gone.id) })), teachers: data.teachers.map((t) => (t.home_room_id === gone.id ? { ...t, home_room_id: null } : t)), classes: data.classes.map((c) => (c.home_room_id === gone.id ? { ...c, home_room_id: null } : c)), site: plan });
  assert.ok(fewer.ok, fewer.ok ? "" : fewer.error);
  assert.ok(fewer.ok && !roomSpots(fewer.data.site!).has(gone.id));

  const twice = structuredClone(plan);
  const places = twice.buildings[0].floors[0].places.filter((p) => p.room_id);
  places[1].room_id = places[0].room_id;
  const bad = parseSchoolData({ ...data, site: twice });
  assert.ok(!bad.ok && /twee keer op de plattegrond/.test(bad.error));
});

test("lokalen bijzetten en op naam koppelen", () => {
  const plan = autoPlan(data.rooms);
  const rooms = [...data.rooms, ...extra];
  assert.equal(roomsNotOnPlan(plan, rooms).length, 3);
  const more = addMissingRooms(plan, rooms);
  assert.equal(roomsNotOnPlan(more, rooms).length, 0);

  const named = structuredClone(plan);
  named.buildings[0].floors[0].places.push({ id: "x", label: "Leskeuken", kind: "keuken", room_id: null, x: 0, z: 0, w: 1, d: 1 });
  assert.equal(roomSpots(linkByName(named, rooms)).get("k1")?.place.id, "x");
});

test("soort ruimte uit de soort lokaal", () => {
  assert.equal(kindForRoom({ type: "sport", name: "Turnzaal" }), "sport");
  assert.equal(kindForRoom({ type: "klas", name: "A101" }), "klas");
  assert.equal(kindForRoom({ type: "labo", name: "Labo" }), "vaklokaal");
  assert.equal(kindForRoom({ type: "techniek", name: "Atelier hout" }), "atelier");
  assert.equal(kindForRoom({ type: "keuken", name: "Leskeuken" }), "keuken");
});

test("wie zit waar op een lesuur", () => {
  const lesson = data.lessons[0];
  const room = data.rooms[0];
  const use = roomUse(data, [{ lesson_id: lesson.id, day: 1, period: 2, room_id: room.id }], 1, 2);
  assert.equal(use.get(room.id)?.[0].subject, lesson.subject);
  assert.equal(roomUse(data, [{ lesson_id: lesson.id, day: 1, period: 2, room_id: room.id }], 1, 3).size, 0);
});
