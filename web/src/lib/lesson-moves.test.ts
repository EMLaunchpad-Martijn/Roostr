import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanMoves, moveItems, moveOptions, moveText, roomChanges, swapOptions } from "./lesson-moves";
import { myDay } from "./my-day";
import { screenBoard } from "./screen";
import type { SchoolData } from "./school-schema";
import { affectedLessons, withMoves, type SubstitutionDay } from "./substitutions";
import type { Placement } from "./types";

// Maandag 4 januari 2027.
const date = "2027-01-04";
const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8.30", "9.20", "10.10", "11.00"], closed: [], holidays: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
    { id: "cas", name: "Cas", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 20, unavailable: [] },
    { id: "1b", name: "1B", size: 20, unavailable: [] },
  ],
  rooms: [
    { id: "r1", name: "A101", capacity: 24, type: "klas" },
    { id: "r2", name: "A102", capacity: 24, type: "klas" },
  ],
  lessons: [
    { id: "wi", subject: "Wiskunde", teacher_ids: ["bert"], class_ids: ["1a"], hours: 1, room_type: "klas" },
    { id: "fr", subject: "Frans", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" },
    { id: "ne", subject: "Nederlands", teacher_ids: ["cas"], class_ids: ["1a"], hours: 1, room_type: "klas" },
    { id: "gs", subject: "Geschiedenis", teacher_ids: ["cas"], class_ids: ["1b"], hours: 1, room_type: "klas" },
  ],
} as unknown as SchoolData;

const placements: Placement[] = [
  { lesson_id: "wi", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "fr", day: 0, period: 1, room_id: "r1" },
  { lesson_id: "ne", day: 0, period: 3, room_id: "r1" },
];

const anAway: SubstitutionDay = { absences: [{ teacherId: "an", part: null, note: "" }], substitutions: [], duties: [] };

test("het laatste of eerste lesuur kan naar een uur dat wegvalt", () => {
  const options = moveOptions(data, placements, date, anAway);
  const last = options.find((o) => o.lesson.id === "ne")!;
  assert.deepEqual(last.move, { lessonId: "ne", from: 3, to: 1 });
  assert.equal(last.gain, "1A is dan na het 2de lesuur klaar (in plaats van na het 4de)");
  assert.deepEqual(last.replaces, [{ lessonId: "fr", period: 1 }]);
  const first = options.find((o) => o.lesson.id === "wi")!;
  assert.deepEqual(first.move, { lessonId: "wi", from: 0, to: 2 });
  assert.equal(first.gain, "1A begint dan pas het 3de lesuur (in plaats van het 1ste)");
  assert.equal(moveText(data, last.move), "Nederlands 1A van het 4de naar het 2de lesuur (9.20)");
});

test("niet als er een vervanger is of als de leerkracht dan les heeft", () => {
  const covered: SubstitutionDay = { ...anAway, substitutions: [{ lessonId: "fr", period: 1, kind: "vervanger", substituteId: "bert", note: "" }] };
  // Het 2de lesuur gaat door met een vervanger; alleen het lege 3de uur blijft over.
  assert.ok(moveOptions(data, placements, date, covered).every((o) => o.move.to === 2));
  const busyCas = [...placements, { lesson_id: "gs", day: 0, period: 1, room_id: "r2" }];
  const options = moveOptions(data, busyCas, date, anAway);
  assert.deepEqual(options.find((o) => o.lesson.id === "ne")?.move, { lessonId: "ne", from: 3, to: 2 });
});

test("een ander lokaal als het eigen lokaal dan bezet is", () => {
  const roomBusy = [...placements, { lesson_id: "gs", day: 0, period: 2, room_id: "r1" }];
  const busyDay: SubstitutionDay = { ...anAway, substitutions: [{ lessonId: "fr", period: 1, kind: "vervanger", substituteId: "bert", note: "" }] };
  // Cas geeft op het 3de uur Geschiedenis: Nederlands kan daar niet heen. Wiskunde wel, maar A101 is bezet.
  const wi = moveOptions(data, roomBusy, date, busyDay).find((o) => o.lesson.id === "wi");
  assert.deepEqual(wi?.move, { lessonId: "wi", from: 0, to: 2, roomId: "r2" });
});

test("cleanMoves houdt alleen wat nog kan", () => {
  const ok = cleanMoves(data, placements, date, anAway, [{ lessonId: "ne", from: 3, to: 1 }]);
  assert.deepEqual(ok, [{ lessonId: "ne", from: 3, to: 1 }]);
  // De les staat niet op dat uur, of de klas heeft dan les die doorgaat.
  assert.deepEqual(cleanMoves(data, placements, date, anAway, [{ lessonId: "ne", from: 2, to: 1 }]), []);
  assert.deepEqual(cleanMoves(data, placements, date, { absences: [], substitutions: [] }, [{ lessonId: "ne", from: 3, to: 1 }]), []);
  // Twee keer dezelfde les naar en van hetzelfde uur: alleen de eerste.
  assert.equal(cleanMoves(data, placements, date, anAway, [{ lessonId: "ne", from: 3, to: 1 }, { lessonId: "ne", from: 1, to: 2 }]).length, 1);
  assert.deepEqual(cleanMoves(data, placements, date, anAway, "rommel"), []);
});

test("met de verschuiving staat de les op het nieuwe uur, overal", () => {
  const day: SubstitutionDay = { ...anAway, substitutions: [{ lessonId: "fr", period: 1, kind: "vervalt", substituteId: null, note: "" }], moves: [{ lessonId: "ne", from: 3, to: 1 }] };
  const moved = withMoves(data, placements, date, day.moves);
  assert.equal(moved.find((p) => p.lesson_id === "ne")!.period, 1);
  assert.deepEqual(withMoves(data, moved, date, day.moves), moved, "twee keer toepassen verandert niets");
  // Een andere dag blijft gewoon.
  assert.deepEqual(withMoves(data, placements, "2027-01-05", day.moves), placements);
  assert.equal(affectedLessons(data, moved, date, day.absences).length, 1);

  const cas = myDay(data, placements, "cas", date, { day, duties: null, care: null, bookings: [] } as never);
  const ne = cas.entries.find((e) => e.key.startsWith("les:ne"))!;
  assert.match(ne.when, /2de lesuur/);
  assert.equal(ne.status, "erbij");
  assert.match(ne.note, /Vandaag verschoven van het 4de lesuur/);

  const board = screenBoard(data, placements, date, day, null);
  const row = board.rows.find((r) => r.status === "verschoven")!;
  assert.equal(row.what, "1A Nederlands");
  assert.equal(row.who, "Cas");
  assert.match(row.absent, /4de lesuur/);

  const items = moveItems(data, day);
  assert.deepEqual([...items.keys()], ["cas"]);
  assert.match(items.get("cas")![0].text, /Nederlands 1A van het 4de naar het 2de lesuur/);
});

test("een lokaal dat vandaag niet beschikbaar is: per les een vrij lokaal", () => {
  const none: SubstitutionDay = { absences: [], substitutions: [] };
  const busy = [...placements, { lesson_id: "gs", day: 0, period: 0, room_id: "r2" }];
  const changes = roomChanges(data, busy, date, none, "r1");
  assert.deepEqual(changes.map((c) => [c.lessonId, c.period, c.rooms]), [
    ["wi", 0, []], // A102 is dan bezet door 1B
    ["fr", 1, ["r2"]],
    ["ne", 3, ["r2"]],
  ]);
  const move = { lessonId: "fr", from: 1, to: 1, roomId: "r2" };
  assert.deepEqual(cleanMoves(data, busy, date, none, [move, { lessonId: "wi", from: 0, to: 0, roomId: "r2" }]), [move], "A102 is bezet op het 1ste lesuur");
  assert.equal(moveText(data, move), "Frans 1A, 2de lesuur (9.20): in A102");
  const day = { ...none, moves: [move] };
  assert.equal(withMoves(data, busy, date, day.moves).find((p) => p.lesson_id === "fr")!.room_id, "r2");
  assert.equal(roomChanges(data, busy, date, day, "r1").find((c) => c.lessonId === "fr")!.chosen, "r2");
  const an = myDay(data, busy, "an", date, { day, duties: null, care: null, bookings: [] } as never);
  const fr = an.entries.find((e) => e.key.startsWith("les:fr"))!;
  assert.equal(fr.place, "A102");
  assert.match(fr.note, /ander lokaal/);
  const row = screenBoard(data, busy, date, day, null).rows.find((r) => r.status === "lokaal")!;
  assert.equal(row.room, "A102");
  assert.equal(row.absent, "in plaats van A101");
});

const plain: SubstitutionDay = { absences: [], substitutions: [], duties: [] };

test("twee leerkrachten van dezelfde klas ruilen een lesuur", () => {
  // An geeft Frans het 2de lesuur; Cas Nederlands het 4de. An kan het 4de, Cas het 2de: ruilen kan.
  const options = swapOptions(data, placements, date, plain, "an");
  const withCas = options.find((o) => o.theirs.lessonId === "ne")!;
  assert.deepEqual(withCas.mine, { lessonId: "fr", period: 1 });
  assert.deepEqual(withCas.moves, [
    { lessonId: "fr", from: 1, to: 3, swap: "ne" },
    { lessonId: "ne", from: 3, to: 1, swap: "fr" },
  ]);
  // Na de ruil staat Frans het 4de en Nederlands het 2de lesuur, in hetzelfde lokaal.
  const after = withMoves(data, placements, date, withCas.moves);
  assert.deepEqual(after.filter((p) => p.day === 0).map((p) => `${p.lesson_id}@${p.period}`).sort(), ["fr@3", "ne@1", "wi@0"]);
  assert.equal(moveText(data, withCas.moves[0]), "Frans 1A van het 2de naar het 4de lesuur (11.00) (geruild met Nederlands)");
  // De mijn-dag van An zegt waarom de les verschoof.
  const day = { ...plain, moves: withCas.moves };
  const an = myDay(data, placements, "an", date, { day, duties: null, care: null, bookings: [] } as never);
  assert.match(an!.entries.find((e) => e.kind === "les")!.note, /geruild met Nederlands van Cas: van het 2de lesuur/);
  // cleanMoves houdt de ruil als geheel, en laat een halve ruil vallen.
  assert.deepEqual(cleanMoves(data, placements, date, plain, withCas.moves), withCas.moves);
  assert.deepEqual(cleanMoves(data, placements, date, plain, [withCas.moves[0]]), []);
});

test("geen ruil als een leerkracht op het nieuwe uur al les heeft of afwezig is", () => {
  // Cas geeft het 2de lesuur Geschiedenis aan 1B: dan kan Cas niet ruilen naar het 2de.
  const busyCas = [...placements, { lesson_id: "gs", day: 0, period: 1, room_id: "r2" }];
  assert.ok(!swapOptions(data, busyCas, date, plain, "an").some((o) => o.theirs.lessonId === "ne"));
  // Een ruil met een les van een andere klas bestaat niet.
  assert.ok(swapOptions(data, busyCas, date, plain, "an").every((o) => o.classId === "1a"));
  // Wie de hele dag afwezig is, ruilt niet.
  assert.deepEqual(swapOptions(data, placements, date, anAway, "an"), []);
  // Een ruil die niet meer kan (Cas heeft nu het 2de les), valt weg bij het bewaren.
  const pair = swapOptions(data, placements, date, plain, "an").find((o) => o.theirs.lessonId === "ne")!.moves;
  assert.deepEqual(cleanMoves(data, busyCas, date, plain, pair), []);
});

test("een ander lokaal voor de dag: geen lokaal dat elke week op dat lesuur dicht is", () => {
  const none: SubstitutionDay = { absences: [], substitutions: [] };
  const closed = { ...data, rooms: data.rooms.map((r) => (r.id === "r2" ? { ...r, unavailable: [{ day: 0, period: 3 }] } : r)) };
  const changes = roomChanges(closed, placements, date, none, "r1");
  assert.deepEqual(changes.find((c) => c.lessonId === "ne")!.rooms, [], "A102 is maandag het 4de lesuur niet beschikbaar");
  assert.deepEqual(changes.find((c) => c.lessonId === "fr")!.rooms, ["r2"]);
});
