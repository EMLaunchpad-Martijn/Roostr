import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanCouncilPlan,
  clock,
  councilCapacity,
  councilClasses,
  councilIssues,
  councilMembers,
  councilTotals,
  councilsOn,
  emptyCouncilPlan,
  planCouncils,
  pruneCouncilPlan,
  slotCount,
  slotTime,
  teacherCouncils,
  type CouncilPlan,
} from "./councils";
import type { SchoolData } from "./school-schema";
import type { Teacher } from "./types";

const teacher = (id: string, name: string): Teacher => ({ id, name, unavailable: [], wishes: [] });
const lesson = (id: string, teachers: string[], classes: string[]) => ({ id, subject: id, teacher_ids: teachers, class_ids: classes, hours: 2, room_type: "klas" });

// Vier klassen. An geeft les in 1A en 1B, Bert in 1B en 2A, Chris alleen in 2B; 3C heeft geen lessen.
function school(): SchoolData {
  return {
    grid: { days: ["Maandag"], periods: ["8.25", "9.15"], closed: [] },
    teachers: [teacher("an", "An"), teacher("bert", "Bert"), teacher("chris", "Chris"), teacher("dirk", "Dirk")],
    classes: [
      { id: "1a", name: "1A", size: 10 },
      { id: "1b", name: "1B", size: 10 },
      { id: "2a", name: "2A", size: 10 },
      { id: "2b", name: "2B", size: 10 },
      { id: "3c", name: "3C", size: 10 },
    ],
    rooms: [],
    lessons: [
      lesson("wis", ["an"], ["1a"]),
      lesson("fr", ["an", "dirk"], ["1b"]),
      lesson("lo", ["bert"], ["1b", "2a"]),
      lesson("ned", ["chris"], ["2b"]),
    ],
  } as SchoolData;
}

const plan = (over: Partial<CouncilPlan> = {}): CouncilPlan => ({
  ...emptyCouncilPlan(),
  sessions: [
    { id: "s1", date: "2027-06-22", start: "13:00", end: "14:00" },
    { id: "s2", date: "2027-06-23", start: "13:00", end: "15:00" },
  ],
  ...over,
});

test("tijden van een moment: hoeveel klassenraden passen er en wanneer begint elke", () => {
  assert.equal(slotCount({ start: "13:00", end: "17:00" }, 30), 8);
  assert.equal(slotCount({ start: "13:00", end: "14:10" }, 30), 2, "een halve plaats telt niet");
  assert.equal(slotCount({ start: "14:00", end: "13:00" }, 30), 0);
  assert.deepEqual(slotTime({ start: "13:00" }, 45, 2), { start: "14:30", end: "15:15" });
  assert.equal(clock("09:05"), "9.05");
  assert.equal(clock("13:30"), "13.30");
});

test("wie in welke klassenraad zit", () => {
  const s = school();
  assert.deepEqual(
    councilClasses(s, { classIds: null }).map((c) => c.id),
    ["1a", "1b", "2a", "2b"],
    "een klas zonder lessen krijgt geen klassenraad",
  );
  assert.deepEqual(councilClasses(s, { classIds: ["2b", "3c"] }).map((c) => c.id), ["2b", "3c"]);
  assert.deepEqual(councilMembers(s, "1b"), ["an", "bert", "dirk"]);
  assert.deepEqual(councilMembers(s, "3c"), []);
});

test("niemand zit in twee klassenraden tegelijk, en elke klas krijgt een plaats", () => {
  const s = school();
  const p = plan({ parallel: 2 });
  const result = planCouncils(s, p);
  assert.deepEqual(result.unplaced, []);
  assert.equal(result.slots.length, 4);
  const done = { ...p, slots: result.slots };
  assert.deepEqual(councilIssues(s, done), []);
  const at = (c: string) => result.slots.find((x) => x.classId === c)!;
  // 1A en 1B delen An, 1B en 2A delen Bert: die staan nooit samen.
  assert.notDeepEqual([at("1a").sessionId, at("1a").index], [at("1b").sessionId, at("1b").index]);
  assert.notDeepEqual([at("2a").sessionId, at("2a").index], [at("1b").sessionId, at("1b").index]);
  // An moet maar één keer komen en wacht niet: 1A en 1B na elkaar op hetzelfde moment.
  const an = teacherCouncils(s, done, "an");
  assert.equal(an.length, 1);
  assert.equal(an[0].waiting, 0);
  assert.deepEqual(councilTotals(s, done), { visits: 4, waiting: 0 });
  assert.equal(planCouncils(s, p).slots.map((x) => `${x.classId}${x.sessionId}${x.index}`).join(), result.slots.map((x) => `${x.classId}${x.sessionId}${x.index}`).join(), "telkens dezelfde uitkomst");
});

test("te weinig plaatsen: de klassen die niet passen worden genoemd", () => {
  const s = school();
  const p = plan({ sessions: [{ id: "s1", date: "2027-06-22", start: "13:00", end: "14:00" }] });
  assert.deepEqual(councilCapacity(s, p), { places: 2, needed: 4 });
  const result = planCouncils(s, p);
  assert.equal(result.slots.length, 2);
  assert.equal(result.unplaced.length, 2);
  const issues = councilIssues(s, { ...p, slots: result.slots });
  assert.match(issues.at(-1)!.text, /^Nog geen plaats voor /);
});

test("vastgezette klassen blijven staan", () => {
  const s = school();
  const p = plan({ slots: [{ classId: "2b", sessionId: "s2", index: 3 }] });
  const result = planCouncils(s, p, ["2b"]);
  assert.deepEqual(result.slots.find((x) => x.classId === "2b"), { classId: "2b", sessionId: "s2", index: 3 });
});

test("problemen: een leerkracht op twee plaatsen, te veel tegelijk, buiten de momenten", () => {
  const s = school();
  const p = plan({
    slots: [
      { classId: "1a", sessionId: "s1", index: 0 },
      { classId: "1b", sessionId: "s1", index: 0 },
      { classId: "2a", sessionId: "s1", index: 5 },
    ],
  });
  const texts = councilIssues(s, p).map((i) => i.text);
  assert.ok(texts.includes("De klassenraad van 2A valt buiten de gekozen momenten."));
  assert.ok(texts.includes("dinsdag 22 juni 2027 om 13.00 uur staan 2 klassenraden tegelijk, er kunnen er 1."), texts.join("\n"));
  assert.ok(texts.includes("An moet dinsdag 22 juni 2027 om 13.00 uur in de klassenraad van 1A en van 1B zijn."));
  assert.ok(texts.some((t) => t.startsWith("Nog geen plaats voor") && t.includes("2B")));
});

test("de klassenraden van een leerkracht op een dag, met wachten", () => {
  const s = school();
  const p = plan({
    slots: [
      { classId: "1a", sessionId: "s2", index: 0 },
      { classId: "1b", sessionId: "s2", index: 3 },
    ],
  });
  const days = teacherCouncils(s, p, "an");
  assert.equal(days.length, 1);
  assert.deepEqual(days[0].councils, [
    { classId: "1a", start: "13:00", end: "13:30" },
    { classId: "1b", start: "14:30", end: "15:00" },
  ]);
  assert.equal(days[0].waiting, 2);
  assert.equal(councilsOn(s, p, "an", "2027-06-23").length, 1);
  assert.equal(councilsOn(s, p, "an", "2027-06-22").length, 0);
  assert.deepEqual(teacherCouncils(s, p, "chris"), []);
});

test("bewaren: alleen geldige momenten, klassen en plaatsen", () => {
  const s = school();
  const ok = cleanCouncilPlan(s, {
    ...plan(),
    name: "",
    classIds: ["1a", "9z", "1a"],
    slots: [
      { classId: "1a", sessionId: "s1", index: 0 },
      { classId: "1a", sessionId: "s1", index: 1 },
      { classId: "9z", sessionId: "s1", index: 0 },
      { classId: "1b", sessionId: "nee", index: 0 },
      { classId: "2a", sessionId: "s1", index: 7 },
    ],
  });
  assert.ok(ok.ok);
  assert.equal(ok.value.name, "Klassenraden");
  assert.deepEqual(ok.value.classIds, ["1a"]);
  assert.deepEqual(ok.value.slots, [{ classId: "1a", sessionId: "s1", index: 0 }]);
  const bad = cleanCouncilPlan(s, { ...plan(), sessions: [{ id: "x", date: "2027-06-22", start: "15:00", end: "13:00" }] });
  assert.deepEqual(bad, { ok: false, error: "Een moment eindigt niet vóór het begint." });
  assert.equal(cleanCouncilPlan(s, { ...plan(), minutes: 5 }).ok, false);
  assert.equal(cleanCouncilPlan(s, { ...plan(), sessions: [plan().sessions[0], plan().sessions[0]] }).ok, false);
  const pruned = pruneCouncilPlan({ ...s, classes: s.classes.filter((c) => c.id !== "1a") }, { ...plan(), slots: [{ classId: "1a", sessionId: "s1", index: 0 }] });
  assert.deepEqual(pruned.slots, []);
});

test("een grote school: 24 klassen in drie namiddagen, niemand dubbel", () => {
  const teachers = Array.from({ length: 40 }, (_, i) => teacher(`t${i}`, `Leerkracht ${i}`));
  const classes = Array.from({ length: 24 }, (_, i) => ({ id: `k${i}`, name: `${Math.floor(i / 4) + 1}${"ABCD"[i % 4]}`, size: 20 }));
  // Elke klas heeft acht leerkrachten; een leerkracht geeft les in een paar klassen van hetzelfde jaar.
  const lessons = classes.flatMap((c, i) =>
    Array.from({ length: 8 }, (_, j) => lesson(`${c.id}-${j}`, [`t${(Math.floor(i / 4) * 6 + j + (i % 4)) % 40}`], [c.id])),
  );
  const s = { grid: { days: ["Maandag"], periods: ["8.25"], closed: [] }, teachers, classes, rooms: [], lessons } as SchoolData;
  const p: CouncilPlan = {
    ...emptyCouncilPlan(),
    parallel: 3,
    sessions: ["2027-06-21", "2027-06-22", "2027-06-24"].map((date, i) => ({ id: `s${i}`, date, start: "13:00", end: "17:00" })),
  };
  const result = planCouncils(s, p);
  assert.deepEqual(result.unplaced, []);
  assert.deepEqual(councilIssues(s, { ...p, slots: result.slots }), []);
});

test("klassen met dezelfde leerkrachten komen samen in één moment als dat past", () => {
  const s = school();
  // Iedereen geeft les in alle vier de klassen.
  const everyone = { ...s, lessons: s.classes.slice(0, 4).map((c) => lesson(`l${c.id}`, ["an", "bert", "chris"], [c.id])) };
  const p = plan({
    sessions: [
      { id: "kort", date: "2027-06-22", start: "13:00", end: "14:00" },
      { id: "lang", date: "2027-06-23", start: "13:00", end: "15:00" },
    ],
  });
  const result = planCouncils(everyone, p);
  assert.deepEqual(result.slots.map((x) => x.sessionId), ["lang", "lang", "lang", "lang"]);
  assert.deepEqual(councilTotals(everyone, { ...p, slots: result.slots }), { visits: 3, waiting: 0 });
  // Met een klas vastgezet in het korte moment: dan schuift de rest niet allemaal mee.
  const kept = planCouncils(everyone, { ...p, slots: [{ classId: "1a", sessionId: "kort", index: 0 }] }, ["1a"]);
  assert.equal(kept.slots.find((x) => x.classId === "1a")?.sessionId, "kort");
  assert.deepEqual(kept.unplaced, []);
});

test("de klassenraden van een leerkracht in de agenda", async () => {
  const { councilIcs } = await import("./ical");
  const s = school();
  const p = plan({ slots: [{ classId: "1a", sessionId: "s2", index: 0 }, { classId: "1b", sessionId: "s2", index: 1 }] });
  const result = councilIcs(s, p, "an", new Date(2027, 0, 5));
  assert.ok(result.ok);
  assert.equal(result.events, 2);
  assert.ok(result.ics.includes("DTSTART;TZID=Europe/Brussels:20270623T130000"));
  assert.ok(result.ics.includes("DTEND;TZID=Europe/Brussels:20270623T140000"));
  assert.ok(result.ics.includes("SUMMARY:Klassenraad 1B"));
  assert.ok(result.ics.includes("DESCRIPTION:Met Bert\\, Dirk."), result.ics);
  assert.ok(result.ics.includes("X-WR-CALNAME:Klassenraden An"));
  const none = councilIcs(s, p, "chris");
  assert.ok(none.ok && none.events === 0);
});
