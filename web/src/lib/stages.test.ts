import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanStagePlan, onStage, onlyMentor, studentStages, planVisits, pruneStagePlan, stageDates, stageIssues, stageWhen, stagesFor, visitHours, visitOptions, visitsOn, type StagePlan, type StagePlacement } from "./stages";
import type { SchoolData } from "./school-schema";
import type { Lesson, Placement } from "./types";

const lesson = (id: string, subject: string, teacher_ids: string[], class_ids: string[]): Lesson => ({ id, subject, teacher_ids, class_ids, hours: 1, room_type: "klas" });

// Ma-vr, vier lesuren. An geeft maandag en dinsdag de eerste twee lesuren les, Bert elke dag het 1ste.
function school(): SchoolData {
  return {
    grid: {
      days: ["ma", "di", "wo", "do", "vr"],
      periods: ["1", "2", "3", "4"],
      closed: [],
      lunch_after: 1,
      holidays: [{ name: "Krokusvakantie", start: "2027-02-08", end: "2027-02-12", part: null }],
    },
    teachers: [
      { id: "an", name: "An", unavailable: [{ day: 3, period: 3 }], wishes: [] },
      { id: "bert", name: "Bert", unavailable: [], wishes: [] },
    ],
    classes: [{ id: "ov3", name: "OV3 A", size: 8, unavailable: [] }],
    rooms: [{ id: "r", name: "A1", type: "klas", capacity: 10 }],
    lessons: [lesson("prak", "Praktijk", ["an"], ["ov3"]), lesson("pav", "PAV", ["bert"], ["ov3"])],
  } as SchoolData;
}
const placements: Placement[] = [
  ...[0, 1].flatMap((day) => [0, 1].map((period) => ({ lesson_id: "prak", day, period, room_id: "r" }))),
  ...[0, 1, 2, 3, 4].map((day) => ({ lesson_id: "pav", day, period: 0, room_id: "r" })),
];
const input = { schedules: [{ status: "gepubliceerd" as const, validFrom: null, placements }] };
const stage = (id: string, extra: Partial<StagePlacement> = {}): StagePlacement => ({
  id,
  label: "L.V.",
  classId: "ov3",
  place: "Bakkerij Smet",
  town: "Brugge",
  start: "2027-02-01",
  end: "2027-02-26",
  weekdays: [1],
  mentorId: "an",
  visits: 2,
  length: 2,
  ...extra,
});
let n = 0;
const newId = () => `v${++n}`;

test("stagedagen: alleen de gekozen weekdagen en geen vakantie", () => {
  // Dinsdagen in februari 2027: 2, 9 (krokus), 16, 23.
  assert.deepEqual(stageDates(school(), stage("s")), ["2027-02-02", "2027-02-16", "2027-02-23"]);
  assert.equal(stageDates(school(), stage("s", { weekdays: [] })).length, 15);
  assert.equal(stageWhen(stage("s", { weekdays: [1, 3] })), "van maandag 1 februari 2027 tot en met vrijdag 26 februari 2027, elke dinsdag en donderdag");
  assert.equal(visitHours({ from: 2, to: 3 }), "3de tot 4de lesuur");
});

test("een bezoek: alleen als de begeleider lang genoeg vrij is", () => {
  const data = school();
  const plan: StagePlan = { placements: [stage("s")], visits: [] };
  const options = visitOptions(data, input, plan, "s", "2027-01-01");
  // Dinsdag heeft An les op het 1ste en 2de lesuur: alleen het 3de en 4de samen.
  assert.ok(options.length > 0);
  assert.ok(options.every((o) => o.from === 2 && o.to === 3), JSON.stringify(options));
  assert.ok(options[0].reasons.includes("na de laatste les"));
  // Op donderdag is An het 4de lesuur niet beschikbaar.
  const thursday = visitOptions(data, input, { placements: [stage("s", { weekdays: [3] })], visits: [] }, "s", "2027-01-01");
  assert.ok(thursday.every((o) => o.to < 3));
  assert.ok(thursday.some((o) => o.from === 0 && o.reasons.includes("geen les die dag")));
  // Zonder begeleider: geen voorstel.
  assert.deepEqual(visitOptions(data, input, { placements: [stage("s", { mentorId: null })], visits: [] }, "s", "2027-01-01"), []);
});

test("bezoeken voorstellen: verspreid over de stage, in dezelfde gemeente na elkaar", () => {
  const data = school();
  const plan: StagePlan = {
    placements: [
      stage("a", { weekdays: [2], end: "2027-03-26" }),
      stage("b", { label: "K.P.", place: "Garage Peeters", weekdays: [2], end: "2027-03-26", length: 1 }),
      stage("c", { label: "Z.D.", place: "Rusthuis", town: "Gent", weekdays: [2], end: "2027-03-26", visits: 1, length: 1 }),
    ],
    visits: [],
  };
  const next = planVisits(data, input, plan, "2027-01-01", newId);
  const of = (id: string) => next.visits.filter((v) => v.placementId === id);
  assert.equal(of("a").length, 2);
  assert.equal(of("b").length, 2);
  assert.equal(of("c").length, 1);
  // Verspreid: niet allebei in dezelfde helft van de stage.
  const [first, second] = of("a").map((v) => v.date).sort();
  assert.ok(first < "2027-02-20" && second > "2027-02-20", `${first} ${second}`);
  // De twee stages in Brugge staan op dezelfde dag, aansluitend.
  for (const v of of("b")) {
    const a = of("a").find((x) => x.date === v.date);
    assert.ok(a, `bezoek op ${v.date} zonder ander bezoek in Brugge`);
    assert.ok(a.to + 1 === v.from || v.to + 1 === a.from);
  }
  assert.equal(stageIssues(data, input, next).visits.size, 0);
  assert.equal(stageIssues(data, input, next).short.size, 0);
  // Nog eens voorstellen verandert niets.
  assert.deepEqual(planVisits(data, input, next, "2027-01-01", newId), next);
  // Bezoeken van An op één dag, in de volgorde van de dag.
  const day = visitsOn(next, of("b")[0].date, "an");
  assert.ok(day.length >= 2 && day[0].visit.from < day[1].visit.from);
});

test("bezoeken die niet meer kunnen: een les, een activiteit, geen stagedag", () => {
  const data = school();
  const plan: StagePlan = {
    placements: [stage("s")],
    visits: [
      { id: "les", placementId: "s", date: "2027-02-02", from: 1, to: 2, teacherId: "an" },
      { id: "vakantie", placementId: "s", date: "2027-02-09", from: 2, to: 3, teacherId: "an" },
      { id: "goed", placementId: "s", date: "2027-02-16", from: 2, to: 3, teacherId: "an" },
      { id: "uitstap", placementId: "s", date: "2027-02-23", from: 2, to: 3, teacherId: "an" },
    ],
  };
  const activities = { activities: [{ id: "x", name: "Sportdag", date: "2027-02-23", until: null, part: null, classIds: [], teacherIds: ["an"] }] };
  const { visits, short } = stageIssues(data, { ...input, activities }, plan);
  assert.equal(visits.get("les"), "An geeft dan les.");
  assert.match(visits.get("vakantie") ?? "", /niet op stage/);
  assert.equal(visits.has("goed"), false);
  assert.equal(visits.get("uitstap"), "An begeleidt dan een activiteit.");
  assert.equal(short.get("s"), 1);
  // Een les die wegvalt omdat de klas zelf op stage is, telt niet.
  const away = { ...data, grid: { ...data.grid, holidays: [...data.grid.holidays!, { name: "Stage", start: "2027-02-02", end: "2027-02-02", part: null, class_ids: ["ov3"] }] } };
  assert.equal(stageIssues(away, input, plan).visits.has("les"), false);
});

test("een gepland rooster vanaf een datum geldt voor de bezoeken daarna", () => {
  const data = school();
  const later = { status: "gepland" as const, validFrom: "2027-02-15", placements: placements.filter((p) => p.lesson_id !== "prak") };
  const plan: StagePlan = { placements: [stage("s")], visits: [] };
  const options = visitOptions(data, { schedules: [later, ...input.schedules] }, plan, "s", "2027-01-01");
  assert.ok(options.some((o) => o.date === "2027-02-16" && o.from === 0 && o.to === 1));
  assert.ok(!options.some((o) => o.date === "2027-02-02" && o.from === 0));
});

test("stages nakijken voor ze bewaard worden", () => {
  const data = school();
  const ok = cleanStagePlan(data, { placements: [stage("s", { weekdays: [1, 6], mentorId: "weg" })], visits: [{ id: "v", placementId: "s", date: "2027-02-02", from: 2, to: 9, teacherId: "an" }, { id: "w", placementId: "s", date: "2027-02-16", from: 2, to: 3, teacherId: "an" }] });
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.placements[0].weekdays, [1]);
  assert.equal(ok.value.placements[0].mentorId, null);
  assert.deepEqual(ok.value.visits.map((v) => v.id), ["w"]);
  const bad = (extra: Partial<StagePlacement>) => cleanStagePlan(data, { placements: [stage("s", extra)], visits: [] });
  assert.deepEqual(bad({ label: " " }), { ok: false, error: "Geef elke leerling initialen of een code." });
  assert.equal(bad({ label: "x".repeat(41) }).ok, false);
  assert.equal(bad({ classId: "weg" }).ok, false);
  assert.deepEqual(bad({ end: "2027-01-01" }), { ok: false, error: "De stage van L.V. eindigt voor ze begint." });
  assert.equal(bad({ start: "2027-02-30" }).ok, false);
  assert.equal(bad({ weekdays: [6] }).ok, false);
  assert.equal(cleanStagePlan(data, null).ok, false);
});

test("wat één begeleider ziet, en opruimen na verwijderen", () => {
  const plan: StagePlan = {
    placements: [stage("a"), stage("b", { mentorId: "bert" })],
    visits: [{ id: "v", placementId: "b", date: "2027-02-16", from: 2, to: 3, teacherId: "an" }],
  };
  assert.deepEqual(onlyMentor(plan, "an").placements.map((p) => p.id), ["a", "b"]);
  assert.deepEqual(onlyMentor(plan, "bert").visits, []);
  assert.deepEqual(onlyMentor(plan, null), { placements: [], visits: [] });
  const data = school();
  const pruned = pruneStagePlan({ ...data, teachers: data.teachers.filter((t) => t.id !== "an") }, plan);
  assert.equal(pruned.placements[0].mentorId, null);
  assert.deepEqual(pruned.visits, []);
});

test("een stagebezoek staat bij Mijn dag van de begeleider", async () => {
  const { myDay } = await import("./my-day");
  const { emptyDay } = await import("./substitutions");
  const plan: StagePlan = { placements: [stage("s")], visits: [{ id: "v", placementId: "s", date: "2027-02-16", from: 2, to: 3, teacherId: "an" }] };
  const day = myDay(school(), placements, "an", "2027-02-16", { day: emptyDay(), duties: null, care: null, bookings: [], stages: plan });
  const entry = day.entries.find((e) => e.kind === "stagebezoek");
  assert.ok(entry);
  assert.equal(entry.title, "Stagebezoek L.V. (OV3 A)");
  assert.equal(entry.place, "Bakkerij Smet, Brugge");
  assert.equal(entry.when, "3de tot 4de lesuur");
  assert.equal(myDay(school(), placements, "bert", "2027-02-16", { day: emptyDay(), duties: null, care: null, bookings: [], stages: plan }).entries.some((e) => e.kind === "stagebezoek"), false);
});

test("wie op stagebezoek is, is bezet voor vervangingen", async () => {
  const { visitBusy } = await import("./stages");
  const plan: StagePlan = { placements: [stage("s")], visits: [{ id: "v", placementId: "s", date: "2027-02-16", from: 2, to: 3, teacherId: "an" }] };
  assert.deepEqual([...visitBusy(plan, "2027-02-16")], ["an@2", "an@3"]);
  assert.equal(visitBusy(plan, "2027-02-17").size, 0);
});

test("Waar is wie? toont wie op stagebezoek is, met de klas en de stageplaats (niet de leerling)", async () => {
  const { whereAt } = await import("./where-now");
  const { emptyDay } = await import("./substitutions");
  const plan: StagePlan = { placements: [stage("s")], visits: [{ id: "v", placementId: "s", date: "2027-02-16", from: 2, to: 3, teacherId: "an" }] };
  const at = whereAt(school(), placements, "2027-02-16", emptyDay(), { activities: null, exams: null, stages: plan }, 2);
  const an = at.teachers.find((t) => t.id === "an");
  assert.deepEqual({ kind: an?.kind, what: an?.what, where: an?.where, who: an?.who }, { kind: "stagebezoek", what: "Stagebezoek", where: "Bakkerij Smet, Brugge", who: "OV3 A" });
  assert.notEqual(whereAt(school(), placements, "2027-02-16", emptyDay(), { activities: null, exams: null, stages: plan }, 1).teachers.find((t) => t.id === "an")?.kind, "stagebezoek");
});

test("stages en bezoeken naar Excel", async () => {
  const { stageSheets } = await import("./daily-sheets");
  const plan: StagePlan = { placements: [stage("s")], visits: [{ id: "v", placementId: "s", date: "2027-02-16", from: 2, to: 3, teacherId: "an" }] };
  const [stages, visits] = stageSheets(school(), plan);
  assert.equal(stages.name, "Stages");
  assert.deepEqual(stages.rows[1], ["L.V.", "OV3 A", "Bakkerij Smet", "Brugge", "van maandag 1 februari 2027 tot en met vrijdag 26 februari 2027, elke dinsdag", 3, "An", "1 van 2"]);
  assert.deepEqual(visits.rows[1], ["dinsdag 16 februari 2027", "3de tot 4de lesuur", "An", "L.V.", "OV3 A", "Bakkerij Smet", "Brugge"]);
});

test("een afwezige begeleider: geen bezoek die dag, en het bezoek moet verzet worden", async () => {
  const { absentVisits } = await import("./stages");
  const data = school();
  const plan: StagePlan = { placements: [stage("s")], visits: [{ id: "v", placementId: "s", date: "2027-02-16", from: 2, to: 3, teacherId: "an" }] };
  const absences = { "2027-02-16": [{ teacherId: "an", part: "namiddag" as const }] };
  assert.equal(stageIssues(data, { ...input, absences }, plan).visits.get("v"), "An is die dag afwezig gemeld.");
  assert.ok(!visitOptions(data, { ...input, absences }, { ...plan, visits: [] }, "s", "2027-01-01").some((o) => o.date === "2027-02-16"));
  // Alleen in de voormiddag afwezig (lesuren 1 en 2): het bezoek op het 3de en 4de kan nog.
  const morning = { "2027-02-16": [{ teacherId: "an", part: "voormiddag" as const }] };
  assert.equal(stageIssues(data, { ...input, absences: morning }, plan).visits.has("v"), false);
  assert.equal(absentVisits(data, plan, "2027-02-16", absences["2027-02-16"]).length, 1);
  assert.equal(absentVisits(data, plan, "2027-02-16", morning["2027-02-16"]).length, 0);
  assert.equal(absentVisits(data, plan, "2027-02-16", [{ teacherId: "bert", part: null }]).length, 0);
});

test("op stage: dezelfde leerling op een stagedag tussen begin en einde, en de stages per weekdag", () => {
  const data = school();
  const plan: StagePlan = { placements: [stage("a"), stage("b", { start: "2027-03-01", end: "2027-03-26", weekdays: [1, 3], place: "Garage" })], visits: [] };
  // Dinsdag 2 februari 2027: op stage (hoofdletters tellen niet), maandag niet, in een andere klas niet.
  assert.equal(onStage(data, plan, "l.v.", ["ov3"], "2027-02-02")?.id, "a");
  assert.equal(onStage(data, plan, "L.V.", ["ov3"], "2027-02-01"), null);
  assert.equal(onStage(data, plan, "L.V.", ["andere"], "2027-02-02"), null);
  assert.equal(onStage(data, plan, "L.V.", ["ov3"], "2027-03-04")?.id, "b");
  assert.equal(onStage(data, null, "L.V.", ["ov3"], "2027-02-02"), null);
  // Per weekdag de eerste stage die nog niet voorbij is.
  const now = studentStages(data, plan, "L.V.", ["ov3"], "2027-01-15");
  assert.deepEqual(now.own.map((p) => p.id), ["a", "b"]);
  assert.deepEqual([...now.byDay].map(([d, p]) => [d, p.id]), [[1, "a"], [3, "b"]]);
  assert.deepEqual([...studentStages(data, plan, "L.V.", ["ov3"], "2027-03-01").byDay].map(([d, p]) => [d, p.id]), [[1, "b"], [3, "b"]]);
});

test("wie de begeleiding niet regelt, ziet alleen de stages van de eigen leerlingen en de eigen klas", () => {
  const plan: StagePlan = {
    placements: [stage("eigen", { mentorId: "an" }), stage("klas", { label: "K.L.", classId: "2a", mentorId: "bert" }), stage("begeleid", { label: "j.d.", classId: "1a", mentorId: "bert" }), stage("ander", { label: "Z.Z.", classId: "3a", mentorId: "bert" })],
    visits: [{ id: "v1", placementId: "klas", date: "2027-02-16", from: 2, to: 3, teacherId: "bert" }, { id: "v2", placementId: "ander", date: "2027-02-16", from: 4, to: 5, teacherId: "bert" }],
  };
  const seen = stagesFor(plan, "an", [{ label: "J.D.", classIds: ["1a"] }], ["2a"]);
  assert.deepEqual(seen.placements.map((p) => p.id), ["eigen", "klas", "begeleid"]);
  assert.deepEqual(seen.visits.map((v) => v.id), ["v1"]);
  assert.deepEqual(stagesFor(plan, null, [], []), { placements: [], visits: [] });
});
