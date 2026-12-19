import assert from "node:assert/strict";
import { test } from "node:test";
import { bookingProblem, freeCounts, roomUse, type Booking } from "./bookings";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

// Maandag 2027-03-01. Twee lokalen, twee lesuren; 1A heeft het 1ste lesuur les in A1.
function school(): SchoolData {
  return {
    grid: { days: ["ma", "di"], periods: ["8.25", "9.15"], closed: [{ day: 1, period: 1 }], lunch_after: 1, holidays: [] },
    teachers: [{ id: "an", name: "An", unavailable: [], wishes: [] }],
    classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
    rooms: [
      { id: "a1", name: "A1", type: "klas", capacity: 20 },
      { id: "pc", name: "Computerklas", type: "ICT", capacity: 20 },
    ],
    lessons: [{ id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas" }],
  } as SchoolData;
}
const placements: Placement[] = [{ lesson_id: "wisk", day: 0, period: 0, room_id: "a1" }];
const monday = "2027-03-01";
const booking: Booking = { id: "b", date: monday, roomId: "pc", period: 0, userId: "u", userName: "Ria", note: "toets" };

test("bezetting van de lokalen: les, vrij, gereserveerd en dicht", () => {
  const data = school();
  const use = roomUse(data, placements, monday, [booking]);
  assert.deepEqual(use.get("a1@0"), { kind: "les", text: "Wiskunde 1A" });
  assert.equal(use.get("a1@1")?.kind, "vrij");
  assert.equal(use.get("pc@0")?.kind, "reservatie");
  assert.deepEqual(freeCounts(use, data), [0, 2]);
  assert.equal(roomUse(data, placements, "2027-03-02", []).get("a1@1")?.kind, "dicht", "dinsdag het 2de lesuur is de school dicht");
});

test("een klas op uitstap maakt haar lokaal vrij", () => {
  const data = school();
  data.grid.holidays = [{ name: "Uitstap", start: monday, end: monday, class_ids: ["1a"] }];
  assert.equal(roomUse(data, placements, monday, []).get("a1@0")?.kind, "vrij");
});

test("reserveren kan alleen als het lokaal vrij is", () => {
  const data = school();
  assert.equal(bookingProblem(data, placements, monday, "a1", 1, []), null);
  assert.equal(bookingProblem(data, placements, monday, "a1", 0, []), "A1 is dan bezet: Wiskunde 1A.");
  assert.equal(bookingProblem(data, placements, monday, "pc", 0, [booking]), "Computerklas is dan al gereserveerd door Ria.");
  assert.equal(bookingProblem(data, placements, monday, "x", 0, []), "Dat lokaal bestaat niet meer.");
  assert.equal(bookingProblem(data, placements, "2027-03-02", "a1", 1, []), "Op dat lesuur is er geen les.");
});

test("een lokaal dat elke week op een lesuur niet beschikbaar is, kan je dan niet reserveren", () => {
  const data = school();
  data.rooms[1] = { ...data.rooms[1], unavailable: [{ day: 0, period: 1 }] };
  const use = roomUse(data, placements, monday, []);
  assert.equal(use.get("pc@1")?.kind, "niet_beschikbaar");
  assert.equal(use.get("pc@0")?.kind, "vrij");
  assert.deepEqual(freeCounts(use, data), [1, 1]);
  assert.match(bookingProblem(data, placements, monday, "pc", 1, []) ?? "", /elke week niet beschikbaar/);
  assert.equal(roomUse(data, placements, "2027-03-02", []).get("pc@0")?.kind, "vrij", "dinsdag is het wel open");
});

test("begeleiding in een vast lokaal: bezet met de begeleider, zonder leerling, alleen op die weekdag", () => {
  const data = school();
  const care = [{ roomId: "pc", day: 0, period: 1, staffId: "an" }];
  assert.deepEqual(roomUse(data, placements, monday, [], care).get("pc@1"), { kind: "les", text: "Begeleiding (An)" });
  assert.equal(roomUse(data, placements, "2027-03-02", [], care).get("pc@1")?.kind, "dicht");
  assert.equal(roomUse(data, placements, "2027-03-02", [], care).get("pc@0")?.kind, "vrij");
  assert.equal(bookingProblem(data, placements, monday, "pc", 1, [], care), "Computerklas is dan bezet: Begeleiding (An).");
  assert.equal(bookingProblem(data, placements, monday, "pc", 0, [], care), null);
});
