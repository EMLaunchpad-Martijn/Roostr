import assert from "node:assert/strict";
import { test } from "node:test";
import { activitiesOn, activityWhen, cleanActivityPlan, companionsOn, teacherActivities, withActivities, type ActivityPlan } from "./activities";
import { myDay } from "./my-day";
import type { SchoolData } from "./school-schema";
import { affectedLessons, lessonsOn } from "./substitutions";
import type { Placement, Teacher } from "./types";
import { yearAgenda, yearEvents } from "./year-calendar";

const teacher = (id: string, name: string): Teacher => ({ id, name, unavailable: [], wishes: [] });

function school(): SchoolData {
  return {
    grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["1", "2", "3", "4", "5", "6"], closed: [], lunch_after: 2, holidays: [] },
    teachers: [teacher("an", "An"), teacher("bert", "Bert"), teacher("chris", "Chris")],
    classes: [
      { id: "1a", name: "1A", size: 10 },
      { id: "1b", name: "1B", size: 10 },
    ],
    rooms: [{ id: "r1", name: "Lokaal 1", capacity: 20, type: "klas" }],
    lessons: [
      { id: "w1a", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
      { id: "w1b", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1b"], hours: 2, room_type: "klas" },
      { id: "n1b", subject: "Nederlands", teacher_ids: ["bert"], class_ids: ["1b"], hours: 2, room_type: "klas" },
    ],
  } as SchoolData;
}

const tuesday = "2027-03-02";
const placements: Placement[] = [
  { lesson_id: "w1a", day: 1, period: 0, room_id: "r1" },
  { lesson_id: "w1b", day: 1, period: 1, room_id: "r1" },
  { lesson_id: "n1b", day: 1, period: 4, room_id: "r1" },
];
const plan: ActivityPlan = {
  activities: [
    { id: "s", name: "Sportdag", date: tuesday, until: null, part: null, classIds: ["1a"], teacherIds: ["an", "chris"] },
    { id: "t", name: "Toneel", date: tuesday, until: null, part: "namiddag", classIds: ["1b"], teacherIds: ["chris"] },
  ],
};

test("een uitstap: de lessen van de klassen die meegaan vallen weg, de andere blijven", () => {
  const s = school();
  const data = withActivities(s, plan);
  assert.equal(s.grid.holidays?.length, 0, "de gegevens zelf blijven ongewijzigd");
  assert.deepEqual(
    lessonsOn(data, placements, tuesday).map((x) => x.lesson.id),
    ["w1b"],
    "1A is weg (hele dag), 1B is 's namiddags naar het toneel",
  );
  // An begeleidt de sportdag: alleen haar les met 1B moet vervangen worden.
  const absences = companionsOn(plan, tuesday).map((c) => ({ ...c }));
  assert.deepEqual(absences, [
    { teacherId: "an", part: null, note: "Begeleidt Sportdag" },
    { teacherId: "chris", part: null, note: "Begeleidt Sportdag, Toneel" },
  ]);
  assert.deepEqual(affectedLessons(data, placements, tuesday, absences).map((a) => a.lesson.id), ["w1b"]);
  assert.equal(withActivities(s, null), s);
});

test("activiteiten nakijken, tonen en voor een leerkracht", () => {
  const s = school();
  const clean = cleanActivityPlan(s, { activities: [{ ...plan.activities[0], classIds: ["1a", "zz"], teacherIds: ["an", "an", "weg"] }] });
  assert.ok(clean.ok);
  assert.deepEqual([clean.value.activities[0].classIds, clean.value.activities[0].teacherIds], [["1a"], ["an"]]);
  assert.equal(cleanActivityPlan(s, { activities: [{ ...plan.activities[0], name: " " }] }).ok, false);
  const long = cleanActivityPlan(s, { activities: [{ ...plan.activities[0], until: "2027-03-30" }] });
  assert.ok(!long.ok && long.error.includes("langer dan 14 dagen"));
  const half = cleanActivityPlan(s, { activities: [{ ...plan.activities[0], until: "2027-03-04", part: "voormiddag" }] });
  assert.ok(!half.ok);
  assert.equal(activityWhen({ date: tuesday, until: "2027-03-04", part: null }), "dinsdag 2 maart 2027 tot en met donderdag 4 maart 2027");
  assert.equal(activityWhen(plan.activities[1]), "dinsdag 2 maart 2027, namiddag");
  assert.deepEqual(activitiesOn(plan, tuesday).map((a) => a.name), ["Sportdag", "Toneel"]);
  assert.deepEqual(activitiesOn(plan, "2027-03-03"), []);
  // Bert begeleidt niets, maar zijn klas 1B gaat naar het toneel.
  assert.deepEqual(teacherActivities(s, plan, "bert").map((x) => [x.activity.name, x.companion]), [["Toneel", false]]);
  assert.deepEqual(teacherActivities(s, plan, "chris").map((x) => x.companion), [true, true]);
});

test("in Mijn dag en in de jaarkalender", () => {
  const s = school();
  const data = withActivities(s, plan);
  const empty = { day: { absences: [], substitutions: [] }, duties: null, care: null, bookings: [] };
  const an = myDay(data, placements, "an", tuesday, { ...empty, activities: plan });
  assert.deepEqual([an.entries[0].kind, an.entries[0].title, an.entries[0].note], ["activiteit", "Sportdag", "Je begeleidt 1A met Chris."]);
  const lesson = an.entries.find((e) => e.kind === "les" && e.title.includes("1A"));
  assert.equal(lesson?.status, "vervalt", "de les met 1A valt weg");
  assert.equal(myDay(data, placements, "bert", tuesday, { ...empty, activities: plan }).entries.some((e) => e.kind === "activiteit"), false);

  const events = yearEvents(s, { activities: plan }, 2026, "bert").filter((e) => e.kind === "activiteit");
  assert.deepEqual(events.map((e) => [e.title, e.mine, e.detail]), [
    ["Sportdag", false, "1A gaat mee; begeleiding: An, Chris"],
    ["Toneel", true, "namiddag; 1B gaat mee; begeleiding: Chris; een klas van jou gaat mee"],
  ]);
  const multi = { activities: { activities: [{ ...plan.activities[0], until: "2027-03-05" }] } };
  const agenda = yearAgenda(s, yearEvents(s, multi, 2026), 2026);
  assert.deepEqual(agenda.map((a) => [a.kind, a.from, a.until]), [["activiteit", tuesday, "2027-03-05"]]);
});
