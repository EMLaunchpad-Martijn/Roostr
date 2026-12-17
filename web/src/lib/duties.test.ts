import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assignmentAt,
  breakName,
  breaksOf,
  breaksOfPost,
  cleanDutyPlan,
  distributeDuties,
  dutiesOf,
  dutyCandidates,
  dutyCounts,
  dutyIssues,
  setAssignment,
  teachingHours,
  totalNeeded,
  type DutyPlan,
} from "./duties";
import type { SchoolData } from "./school-schema";
import type { Placement, Teacher } from "./types";

const teacher = (id: string, name: string, extra: Partial<Teacher> = {}): Teacher => ({ id, name, unavailable: [], wishes: [], ...extra });

// Twee dagen, vier lesuren, een pauze na het 2de lesuur; op dinsdag zijn de laatste twee uren gesloten.
function school(): SchoolData {
  return {
    grid: {
      days: ["Maandag", "Dinsdag"],
      periods: ["8.25", "9.15", "10.20", "11.10"],
      closed: [{ day: 1, period: 2 }, { day: 1, period: 3 }],
      breaks_after: [0],
      lunch_after: 1,
    },
    teachers: [teacher("an", "An"), teacher("bert", "Bert"), teacher("chris", "Chris"), teacher("dirk", "Dirk")],
    classes: [{ id: "1a", name: "1A", size: 10 }],
    rooms: [{ id: "r", name: "R", type: "klas", capacity: 20 }],
    lessons: [
      { id: "a", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 4, room_type: "klas" },
      { id: "b", subject: "Frans", teacher_ids: ["bert"], class_ids: ["1a"], hours: 2, room_type: "klas" },
      { id: "c", subject: "LO", teacher_ids: ["chris"], class_ids: ["1a"], hours: 1, room_type: "klas", week: "A" },
    ],
  } as SchoolData;
}

const placements: Placement[] = [
  { lesson_id: "a", day: 0, period: 0, room_id: "r" },
  { lesson_id: "a", day: 0, period: 1, room_id: "r" },
  { lesson_id: "b", day: 0, period: 2, room_id: "r" },
  { lesson_id: "c", day: 0, period: 3, room_id: "r" },
  { lesson_id: "a", day: 1, period: 0, room_id: "r" },
  { lesson_id: "a", day: 1, period: 1, room_id: "r" },
  { lesson_id: "b", day: 1, period: 1, room_id: "r" },
];

test("de pauzes van de school, zonder middagpauze als er na de middag geen les is", () => {
  const grid = school().grid;
  assert.deepEqual(breaksOf(grid), [
    { day: 0, after: -1 },
    { day: 0, after: 0 },
    { day: 0, after: 1 },
    { day: 1, after: -1 },
    { day: 1, after: 0 },
  ]);
  assert.equal(breakName(grid, -1), "Voor de eerste les");
  assert.equal(breakName(grid, 0), "Pauze na het 1ste lesuur");
  assert.equal(breakName(grid, 1), "Middagpauze");
  assert.equal(breakName(grid, 2), "Pauze na het 3de lesuur");
});

test("een plaats zonder gekozen pauzes heeft toezicht op alle pauzes", () => {
  const grid = school().grid;
  assert.equal(breaksOfPost(grid, { id: "p", name: "Speelplaats", needed: 1, breaks: [] }).length, 5);
  assert.deepEqual(breaksOfPost(grid, { id: "p", name: "Refter", needed: 2, breaks: [{ day: 0, after: 1 }, { day: 1, after: 1 }] }), [{ day: 0, after: 1 }]);
  const plan: DutyPlan = {
    posts: [
      { id: "p", name: "Speelplaats", needed: 1, breaks: [] },
      { id: "q", name: "Refter", needed: 2, breaks: [{ day: 0, after: 1 }] },
    ],
    assignments: [],
  };
  assert.equal(totalNeeded(school(), plan), 7);
});

test("lesuren per week: een les om de twee weken telt voor de helft", () => {
  assert.deepEqual(Object.fromEntries(teachingHours(school(), placements)), { an: 4, bert: 2, chris: 0.5 });
});

test("kandidaten: wie die dag geen les heeft valt weg, wie voor en na de pauze lesgeeft staat bovenaan", () => {
  const data = school();
  const plan: DutyPlan = { posts: [{ id: "p", name: "Speelplaats", needed: 1, breaks: [] }], assignments: [] };
  const list = dutyCandidates(data, placements, plan, { day: 0, after: 0 }, "p");
  assert.deepEqual(list.map((c) => c.teacher.id), ["an", "bert", "chris"], "Dirk heeft geen les");
  assert.ok(list[0].reasons.includes("geeft les voor en na de pauze"));
  assert.ok(list.find((c) => c.teacher.id === "bert")!.reasons.includes("begint later"));
  const lunch = dutyCandidates(data, placements, plan, { day: 0, after: 1 }, "p");
  assert.ok(lunch.find((c) => c.teacher.id === "bert")!.reasons.includes("geeft les na de pauze"));
  assert.ok(lunch.find((c) => c.teacher.id === "an")!.reasons.includes("geeft les voor de pauze"));
});

test("kandidaten: niet twee plaatsen tegelijk, en wie al een toezicht heeft die dag zakt", () => {
  const data = school();
  let plan: DutyPlan = {
    posts: [
      { id: "p", name: "Speelplaats", needed: 1, breaks: [] },
      { id: "q", name: "Poort", needed: 1, breaks: [] },
    ],
    assignments: [],
  };
  plan = setAssignment(plan, "q", { day: 0, after: 0 }, ["an"]);
  assert.ok(!dutyCandidates(data, placements, plan, { day: 0, after: 0 }, "p").some((c) => c.teacher.id === "an"));
  const lunch = dutyCandidates(data, placements, plan, { day: 0, after: 1 }, "p").find((c) => c.teacher.id === "an")!;
  assert.ok(lunch.reasons.includes("heeft die dag al een toezicht"));
});

test("onbeschikbaar rond de pauze: geen kandidaat", () => {
  const data = school();
  data.teachers = data.teachers.map((t) => (t.id === "bert" ? { ...t, unavailable: [{ day: 0, period: 1 }, { day: 0, period: 2 }] } : t));
  const plan: DutyPlan = { posts: [{ id: "p", name: "Speelplaats", needed: 1, breaks: [] }], assignments: [] };
  assert.ok(!dutyCandidates(data, placements, plan, { day: 0, after: 1 }, "p").some((c) => c.teacher.id === "bert"));
});

test("eerlijk verdelen: elke plek gevuld, niemand twee keer op dezelfde pauze, wie meer lesgeeft doet meer", () => {
  const data = school();
  const plan: DutyPlan = { posts: [{ id: "p", name: "Speelplaats", needed: 1, breaks: [] }, { id: "q", name: "Poort", needed: 1, breaks: [] }], assignments: [] };
  const kept = setAssignment(plan, "p", { day: 1, after: -1 }, ["bert"]);
  const done = distributeDuties(data, placements, kept);
  assert.deepEqual(assignmentAt(done, "p", { day: 1, after: -1 }).teacherIds, ["bert"], "wat al ingevuld was, blijft");
  for (const brk of breaksOf(data.grid)) {
    const p = assignmentAt(done, "p", brk).teacherIds;
    const q = assignmentAt(done, "q", brk).teacherIds;
    assert.equal(p.length, 1, `speelplaats op ${JSON.stringify(brk)}`);
    assert.equal(q.length, 1);
    assert.notEqual(p[0], q[0]);
  }
  const counts = dutyCounts(done);
  assert.equal(counts.get("dirk") ?? 0, 0);
  assert.ok((counts.get("an") ?? 0) >= (counts.get("chris") ?? 0));
  assert.deepEqual(dutyIssues(data, placements, done), []);
  assert.ok(dutiesOf(done, "an").every((a, i, list) => i === 0 || list[i - 1].day < a.day || (list[i - 1].day === a.day && list[i - 1].after < a.after)));
});

test("problemen: te weinig mensen, niet op school, op twee plaatsen tegelijk", () => {
  const data = school();
  let plan: DutyPlan = {
    posts: [
      { id: "p", name: "Speelplaats", needed: 2, breaks: [{ day: 0, after: 0 }] },
      { id: "q", name: "Poort", needed: 1, breaks: [{ day: 0, after: 0 }] },
    ],
    assignments: [],
  };
  plan = setAssignment(plan, "p", { day: 0, after: 0 }, ["dirk"]);
  plan = setAssignment(plan, "q", { day: 0, after: 0 }, ["dirk"]);
  assert.deepEqual(
    dutyIssues(data, placements, plan).map((i) => `${i.postId}: ${i.text}`),
    ["p: Dirk heeft die dag geen les.", "p: Dirk staat dan ook op een andere plaats.", "p: Nog 1 nodig.", "q: Dirk heeft die dag geen les.", "q: Dirk staat dan ook op een andere plaats."],
  );
});

test("wat de browser stuurt, wordt nagekeken", () => {
  const data = school();
  const ok = cleanDutyPlan(data, {
    posts: [{ id: "p", name: " Speelplaats ", needed: 2, breaks: [{ day: 0, after: 0 }, { day: 5, after: 0 }, "x"] }],
    assignments: [
      { postId: "p", day: 0, after: 0, teacherIds: ["an", "bert", "chris"] },
      { postId: "p", day: 1, after: 0, teacherIds: ["an"] },
      { postId: "weg", day: 0, after: 0, teacherIds: ["an"] },
    ],
  });
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.posts, [{ id: "p", name: "Speelplaats", needed: 2, breaks: [{ day: 0, after: 0 }] }]);
  assert.deepEqual(ok.value.assignments, [{ postId: "p", day: 0, after: 0, teacherIds: ["an", "bert"] }], "te veel mensen, een pauze buiten de plaats en een onbekende plaats vallen weg");
  const bad = (input: unknown) => {
    const r = cleanDutyPlan(data, input);
    return r.ok ? null : r.error;
  };
  assert.equal(bad("x"), "De toezichten konden niet gelezen worden.");
  assert.equal(bad({ posts: [{ id: "p", name: "", needed: 1 }] }), "Geef elke plaats voor toezicht een naam van hoogstens 60 tekens.");
  assert.equal(bad({ posts: [{ id: "p", name: "Poort", needed: 9 }] }), "Op Poort zijn 1 tot 6 mensen nodig.");
  assert.equal(
    bad({ posts: [{ id: "p", name: "Poort", needed: 1 }], assignments: [{ postId: "p", day: 0, after: 0, teacherIds: ["zoe"] }] }),
    "Een toezicht verwijst naar een leerkracht die niet meer bestaat.",
  );
});
