import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanMeetingPlan, classTeam, meetingBusy, meetingConflicts, meetingOptions, meetingsOn, planStandby, pruneMeetingPlan, standbyCoverage, standbyOn, withMeetingTimes, type MeetingPlan } from "./meetings";
import { candidatesFor } from "./substitutions";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

// Twee dagen van vier lesuren. An geeft les op ma 1-2 en di 1, Bert op ma 2 en ma 4, Carl (kine) begeleidt op di 2.
const data = {
  grid: { days: ["ma", "di"], periods: ["8.30", "9.20", "10.25", "11.15"], closed: [{ day: 1, period: 3 }], breaks_after: [], lunch_after: null, holidays: [] },
  teachers: [
    { id: "an", name: "Juf An", unavailable: [], wishes: [] },
    { id: "bert", name: "Meester Bert", unavailable: [{ day: 1, period: 0 }], wishes: [] },
    { id: "carl", name: "Carl", role: "therapeut", unavailable: [], wishes: [] },
  ],
  classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
  rooms: [{ id: "r1", name: "A101", capacity: 20, type: "klas" }],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 3, room_type: "klas" },
    { id: "lo", subject: "LO", teacher_ids: ["bert"], class_ids: ["1a"], hours: 2, room_type: "klas" },
  ],
} as unknown as SchoolData;
const placements: Placement[] = [
  { lesson_id: "wisk", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "wisk", day: 0, period: 1, room_id: "r1" },
  { lesson_id: "lo", day: 0, period: 2, room_id: "r1" },
  { lesson_id: "lo", day: 0, period: 3, room_id: "r1" },
  { lesson_id: "wisk", day: 1, period: 0, room_id: "r1" },
];
const care = { items: [{ id: "k", staffId: "carl", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }], slots: [{ itemId: "k", day: 1, period: 1 }] };
const mdo = { id: "m1", name: "MDO 1A", staffIds: ["an", "bert", "carl"], sessions: 1, slots: [] };
const plan: MeetingPlan = { meetings: [mdo] };

test("het klasteam: wie lesgeeft en wie begeleidt", () => {
  assert.deepEqual(classTeam(data, care, "1a"), ["an", "bert", "carl"]);
  assert.deepEqual(classTeam(data, null, "1a"), ["an", "bert"]);
});

test("uren waarop iedereen vrij is, het best passende eerst, en wie anders niet kan", () => {
  const options = meetingOptions(data, placements, care, plan, mdo);
  const free = options.filter((o) => o.blockers.length === 0).map((o) => `${o.day}-${o.period}`);
  // Maandag geeft iemand altijd les; dinsdag 1ste: An geeft les en Bert is niet beschikbaar; 2de: Carl begeleidt; 4de is dicht.
  assert.deepEqual(free, ["1-2"]);
  const best = options[0];
  assert.equal(`${best.day}-${best.period}`, "1-2");
  assert.ok(best.notes.some((n) => n.includes("Meester Bert heeft die dag geen les")), best.notes.join(" | "));
  const tuesdayFirst = options.find((o) => o.day === 1 && o.period === 0)!;
  assert.deepEqual(
    tuesdayFirst.blockers.map((b) => `${b.staffId} ${b.reason}`),
    ["an geeft Wiskunde aan 1A", "bert is dan niet beschikbaar"],
  );
  assert.ok(!options.some((o) => o.day === 1 && o.period === 3), "een gesloten lesuur komt niet voor");
});

test("een ander overleg met dezelfde collega telt ook, en een gekozen uur dat niet meer kan, valt op", () => {
  const other = { id: "m2", name: "Vakgroep", staffIds: ["an", "bert"], sessions: 1, slots: [{ day: 1, period: 2 }] };
  const both: MeetingPlan = { meetings: [mdo, other] };
  const option = meetingOptions(data, placements, care, both, mdo).find((o) => o.day === 1 && o.period === 2)!;
  assert.deepEqual(option.blockers.map((b) => b.reason), ["heeft dan Vakgroep", "heeft dan Vakgroep"]);
  const chosen: MeetingPlan = { meetings: [{ ...mdo, slots: [{ day: 0, period: 1 }] }] };
  const conflicts = meetingConflicts(data, placements, care, chosen);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0].blockers.map((b) => b.staffId), ["an"]);
});

test("de solver krijgt de overleguren als niet beschikbaar; bewaarde gegevens blijven ongewijzigd", () => {
  const chosen: MeetingPlan = { meetings: [{ ...mdo, slots: [{ day: 1, period: 2 }, { day: 1, period: 0 }] }] };
  const solverData = withMeetingTimes(data, chosen);
  assert.deepEqual(solverData.teachers.find((t) => t.id === "an")!.unavailable, [{ day: 1, period: 2 }, { day: 1, period: 0 }]);
  // Bert was al niet beschikbaar op di 1ste: dat staat er maar één keer.
  assert.deepEqual(solverData.teachers.find((t) => t.id === "bert")!.unavailable, [{ day: 1, period: 0 }, { day: 1, period: 2 }]);
  assert.deepEqual(data.teachers[0].unavailable, []);
  assert.equal(withMeetingTimes(data, plan), data);
});

test("overleg op een datum, wie dan bezig is, en wat niet meer bestaat", () => {
  const chosen: MeetingPlan = { meetings: [{ ...mdo, slots: [{ day: 1, period: 2 }] }] };
  // Dinsdag 2 maart 2027.
  assert.deepEqual(meetingsOn(data, chosen, "2027-03-02").map((m) => m.period), [2]);
  assert.deepEqual(meetingsOn(data, chosen, "2027-03-01"), []);
  assert.deepEqual([...meetingBusy(data, chosen, "2027-03-02")], ["an@2", "bert@2", "carl@2"]);
  const pruned = pruneMeetingPlan({ ...data, teachers: data.teachers.slice(0, 2) }, chosen);
  assert.deepEqual(pruned.meetings[0].staffIds, ["an", "bert"]);
});

test("bewaren: naam, minstens twee collega's, uren binnen de dagindeling en niet meer dan per week", () => {
  const ok = cleanMeetingPlan(data, { meetings: [{ ...mdo, sessions: 1, slots: [{ day: 1, period: 2 }, { day: 0, period: 0 }, { day: 1, period: 3 }, { day: 9, period: 0 }] }] });
  assert.ok(ok.ok);
  assert.deepEqual(ok.ok && ok.value.meetings[0].slots, [{ day: 1, period: 2 }]);
  const alone = cleanMeetingPlan(data, { meetings: [{ ...mdo, staffIds: ["an"] }] });
  assert.ok(!alone.ok && alone.error.includes("2 tot"));
  const ghost = cleanMeetingPlan(data, { meetings: [{ ...mdo, staffIds: ["an", "zoe"] }] });
  assert.ok(!ghost.ok && ghost.error.includes("bestaat niet meer"));
  const noName = cleanMeetingPlan(data, { meetings: [{ ...mdo, name: " " }] });
  assert.ok(!noName.ok);
});

test("permanentie: verspreid over vrije uren, niet als bezet maar eerst voorgesteld als vervanger", () => {
  const standby = (id: string, staffId: string, sessions: number) => ({ id, kind: "permanentie" as const, name: "Permanentie", staffIds: [staffId], sessions, slots: [] });
  const planned = planStandby(data, placements, care, { meetings: [mdo, standby("p1", "carl", 2), standby("p2", "bert", 1)] });
  const carl = planned.meetings.find((m) => m.id === "p1")!;
  const bert = planned.meetings.find((m) => m.id === "p2")!;
  assert.equal(carl.slots.length, 2);
  assert.equal(bert.slots.length, 1);
  assert.equal(planned.meetings.find((m) => m.id === "m1")!.slots.length, 0, "een overleg wordt niet mee verdeeld");
  // Nooit op een uur waarop die collega lesgeeft, begeleidt of niet beschikbaar is; niet twee keer hetzelfde uur.
  assert.ok(!carl.slots.some((s) => s.day === 1 && s.period === 1));
  assert.ok(!bert.slots.some((s) => (s.day === 0 && s.period >= 2) || (s.day === 1 && s.period === 0)));
  const coverage = standbyCoverage(planned);
  assert.ok([...coverage.values()].every((ids) => ids.length === 1), "elk uur hoogstens één collega met permanentie");
  // Op een dinsdag met Carl op permanentie: niet bezet, en eerst voorgesteld.
  const tuesday = { meetings: [{ ...standby("p1", "carl", 1), slots: [{ day: 1, period: 0 }] }] };
  assert.deepEqual([...standbyOn(data, tuesday, "2027-03-02")], ["carl@0"]);
  assert.equal(meetingBusy(data, tuesday, "2027-03-02").size, 0);
  const lesson = data.lessons[0];
  const ranked = candidatesFor(data, placements, "2027-03-02", { lesson, period: 0 }, [{ teacherId: "an", part: null, note: "" }], [], new Map(), new Set(), standbyOn(data, tuesday, "2027-03-02"));
  assert.equal(ranked[0].teacher.id, "carl");
  assert.ok(ranked[0].reasons.includes("heeft permanentie"));
});

test("permanentie bewaren: precies één collega, hoogstens tien uren", () => {
  const one = cleanMeetingPlan(data, { meetings: [{ id: "p", kind: "permanentie", name: "Permanentie", staffIds: ["carl"], sessions: 8, slots: [] }] });
  assert.ok(one.ok && one.value.meetings[0].kind === "permanentie");
  const two = cleanMeetingPlan(data, { meetings: [{ id: "p", kind: "permanentie", name: "Permanentie", staffIds: ["carl", "an"], sessions: 1, slots: [] }] });
  assert.ok(!two.ok);
  const many = cleanMeetingPlan(data, { meetings: [{ id: "p", kind: "permanentie", name: "Permanentie", staffIds: ["carl"], sessions: 11, slots: [] }] });
  assert.ok(!many.ok);
});
