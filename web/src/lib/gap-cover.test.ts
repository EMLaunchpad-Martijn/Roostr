import assert from "node:assert/strict";
import { test } from "node:test";
import { dutySheets } from "./daily-sheets";
import { cleanDutyPlan, emptyPlan } from "./duties";
import { classGaps, cleanCovers, coverCandidates, coverIssue, currentCovers, distributeCovers, setCover } from "./gap-cover";
import { myDay } from "./my-day";
import type { SchoolData } from "./school-schema";
import { emptyDay } from "./substitutions";
import type { Lesson, Placement } from "./types";

const lesson = (id: string, teacher: string, cls: string, week?: "A" | "B"): Lesson => ({
  id,
  subject: id.slice(0, 3),
  teacher_ids: [teacher],
  class_ids: [cls],
  hours: 1,
  room_type: "klas",
  ...(week ? { week } : {}),
});

// Maandag 2027-03-01. 1A heeft les het 1ste en 4de lesuur: het 2de en 3de zijn springuren.
const data = {
  grid: { days: ["ma", "di"], periods: ["1", "2", "3", "4", "5"], closed: [{ day: 1, period: 4 }], holidays: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
    { id: "cas", name: "Cas", unavailable: [{ day: 0, period: 2 }], wishes: [] },
    { id: "dina", name: "Dina", role: "begeleider", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 8, unavailable: [{ day: 0, period: 1 }] },
  ],
  rooms: [{ id: "r1", name: "Lokaal 1", capacity: 20, type: "klas" }],
  lessons: [
    lesson("wis1a", "an", "1a"),
    lesson("ned1a", "bert", "1a"),
    lesson("wis1b", "cas", "1b"),
    lesson("ned1b", "dina", "1b"),
    lesson("fra1b", "bert", "1b"),
  ],
} as unknown as SchoolData;

const placements: Placement[] = [
  { lesson_id: "wis1a", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "ned1a", day: 0, period: 3, room_id: "r1" },
  // 1B: 1ste lesuur, 2de niet op school, 3de les: geen springuur.
  { lesson_id: "wis1b", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "ned1b", day: 0, period: 2, room_id: "r1" },
  { lesson_id: "fra1b", day: 0, period: 4, room_id: "r1" },
];

test("springuren van klassen: tussen twee lessen, niet als de klas weg is", () => {
  const gaps = classGaps(data, placements);
  assert.deepEqual(
    gaps.map((g) => `${g.classId} ${g.day}-${g.period} ${g.week}`),
    ["1a 0-1 null", "1a 0-2 null", "1b 0-3 null"],
  );
});

test("springuren in week A of B komen apart terug", () => {
  const ab = { ...data, lessons: [...data.lessons.filter((l) => l.id !== "ned1a"), lesson("ned1a", "bert", "1a", "A"), lesson("lo1a", "an", "1a", "B")] };
  const moved = [...placements.filter((p) => p.lesson_id !== "ned1a"), { lesson_id: "ned1a", day: 0, period: 3, room_id: "r1" }, { lesson_id: "lo1a", day: 0, period: 2, room_id: "r1" }];
  const gaps = classGaps(ab, moved).filter((g) => g.classId === "1a");
  // Week A: les 1ste en 4de, springuren 2de en 3de. Week B: les 1ste en 3de, springuur 2de.
  assert.deepEqual(
    gaps.map((g) => `${g.period} ${g.week}`),
    ["1 null", "2 A"],
  );
});

test("wie kan opvangen: op school, geen les, beschikbaar; eerst wie de klas kent", () => {
  const gap = { day: 0, period: 1, classId: "1a", week: null };
  const names = coverCandidates(data, placements, [], gap).map((c) => c.teacher.name);
  // An geeft 1A les en net ervoor; Cas en Dina hebben les die dag; Bert ook (4de uur van 1A, 5de van 1B).
  assert.equal(names[0], "An");
  assert.ok(names.includes("Bert") && names.includes("Cas") && names.includes("Dina"));
  // Cas is niet beschikbaar op het 3de lesuur; Dina heeft dan zelf les.
  const third = coverCandidates(data, placements, [], { day: 0, period: 2, classId: "1a", week: null }).map((c) => c.teacher.id);
  assert.ok(!third.includes("cas") && !third.includes("dina"));
  // Wie al een andere klas opvangt op dat lesuur, valt weg.
  const busy = setCover([], { day: 0, period: 3, classId: "1b", week: null }, "an");
  assert.ok(!coverCandidates(data, placements, busy, { day: 0, period: 3, classId: "1a", week: null }).some((c) => c.teacher.id === "an"));
});

test("de opvang eerlijk verdelen, en bewaren", () => {
  const covers = distributeCovers(data, placements, []);
  assert.equal(covers.length, 3, "elk springuur heeft iemand");
  for (const c of covers) assert.equal(coverIssue(data, placements, covers, c), null);
  // Niet twee keer dezelfde als het anders kan: drie springuren, vier mensen.
  assert.ok(new Set(covers.map((c) => c.teacherId)).size >= 2);
  // Een verkeerde opvang wordt gemeld.
  const wrong = setCover(covers, { day: 0, period: 1, classId: "1a", week: null }, "bert");
  const fine = wrong.find((c) => c.period === 1 && c.classId === "1a")!;
  assert.equal(coverIssue(data, placements, wrong, fine), null);
  const clash = setCover([], { day: 0, period: 2, classId: "1a", week: null }, "dina");
  assert.equal(coverIssue(data, placements, clash, clash[0]), "Dina heeft dan zelf les.");
  // Na een nieuw rooster vallen springuren die er niet meer zijn weg.
  const filled = [...placements, { lesson_id: "wis1a", day: 0, period: 1, room_id: "r1" }];
  assert.equal(currentCovers(data, filled, covers).filter((c) => c.classId === "1a" && c.period === 1).length, 0);
  // Bewaren: cleanDutyPlan houdt de opvang, en weigert een onbekende leerkracht.
  const saved = cleanDutyPlan(data, { ...emptyPlan(), covers });
  assert.ok(saved.ok && saved.value.covers?.length === 3);
  const bad = cleanDutyPlan(data, { ...emptyPlan(), covers: [{ day: 0, period: 1, classId: "1a", week: null, teacherId: "x" }] });
  assert.ok(!bad.ok);
  assert.deepEqual(cleanCovers(data, [{ day: 9, period: 1, classId: "1a", teacherId: "an" }, { day: 0, period: 1, classId: "zz", teacherId: "an" }]), []);
  // Excel: een tabblad Opvang.
  const sheets = dutySheets(data, { ...emptyPlan(), covers });
  const opvang = sheets.find((s) => s.name === "Opvang");
  assert.ok(opvang);
  assert.equal(opvang.rows.length, 4);
});

test("de opvang staat op Mijn dag, zolang de klas dan geen les heeft", () => {
  const covers = setCover([], { day: 0, period: 1, classId: "1a", week: null }, "cas");
  const input = { day: emptyDay(), duties: { ...emptyPlan(), covers }, care: null, bookings: [] };
  const entry = myDay(data, placements, "cas", "2027-03-01", input).entries.find((e) => e.key.startsWith("opvang:"));
  assert.ok(entry);
  assert.equal(entry.title, "Opvang 1A");
  assert.equal(entry.status, "gewoon");
  // Op dinsdag niet, en ook niet als de klas toch les heeft.
  assert.equal(myDay(data, placements, "cas", "2027-03-02", input).entries.filter((e) => e.key.startsWith("opvang:")).length, 0);
  const filled = [...placements, { lesson_id: "wis1a", day: 0, period: 1, room_id: "r1" }];
  assert.equal(myDay(data, filled, "cas", "2027-03-01", input).entries.filter((e) => e.key.startsWith("opvang:")).length, 0);
});
