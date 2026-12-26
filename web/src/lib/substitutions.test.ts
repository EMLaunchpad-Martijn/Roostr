import assert from "node:assert/strict";
import { test } from "node:test";
import { myDay } from "./my-day";
import type { SchoolData } from "./school-schema";
import type { DutyPlan } from "./duties";
import {
  absentAt,
  affectedDuties,
  affectedLessons,
  dutySubstituteCandidates,
  mineFrom,
  newSubstitutes,
  relevantDutySubstitutions,
  substituteItems,
  candidatesFor,
  canWithdrawOwnAbsence,
  careOn,
  cleanSubstitutionDay,
  dayIndexOf,
  lessonsOn,
  nextSchoolDay,
  recentCounts,
  relevantSubstitutions,
  schoolDaysAfter,
  schoolYearStart,
  withAbsence,
  substitutionTally,
  schoolOpen,
  substitutionClashes,
  substitutionsFor,
  suggestSubstitutions,
  suggestForDays,
  withInterim,
  lostSubstitutes,
  openOnDay,
  taskFor,
  ownAffected,
  withTasks,
  weekDates,
  weekOn,
  weekSummary,
  type Substitution,
  type SubstitutionDay,
} from "./substitutions";
import type { Lesson, Placement, Teacher } from "./types";

const teacher = (id: string, name: string, extra: Partial<Teacher> = {}): Teacher => ({ id, name, unavailable: [], wishes: [], ...extra });
const lesson = (id: string, subject: string, teacher_ids: string[], class_ids: string[], extra: Partial<Lesson> = {}): Lesson => ({
  id,
  subject,
  teacher_ids,
  class_ids,
  hours: 1,
  room_type: "klas",
  ...extra,
});

// Maandag 2027-03-01 tot vrijdag 2027-03-05; voormiddag = lesuren 0-3, namiddag 4-6.
function school(extra: Partial<SchoolData> = {}): SchoolData {
  return {
    grid: {
      days: ["ma", "di", "wo", "do", "vr"],
      periods: ["1", "2", "3", "4", "5", "6", "7"],
      closed: [{ day: 2, period: 4 }, { day: 2, period: 5 }, { day: 2, period: 6 }],
      lunch_after: 3,
      holidays: [],
    },
    teachers: [
      teacher("an", "An"),
      teacher("bert", "Bert"),
      teacher("chris", "Chris"),
      teacher("dirk", "Dirk", { role: "begeleider" }),
      teacher("els", "Els"),
    ],
    classes: [
      { id: "1a", name: "1A", size: 8, unavailable: [] },
      { id: "1b", name: "1B", size: 8, unavailable: [] },
    ],
    rooms: [{ id: "r1", name: "Lokaal 1", capacity: 20, type: "klas" }],
    lessons: [
      lesson("wisk1a", "Wiskunde", ["an"], ["1a"]),
      lesson("frans1a", "Frans", ["an", "dirk"], ["1a"]),
      lesson("wisk1b", "Wiskunde", ["bert"], ["1b"]),
      lesson("ned1b", "Nederlands", ["chris"], ["1b"]),
      lesson("lo1a", "LO", ["els"], ["1a"]),
    ],
    ...extra,
  } as SchoolData;
}

const monday = "2027-03-01";
const placements: Placement[] = [
  { lesson_id: "wisk1a", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "frans1a", day: 0, period: 1, room_id: "r1" },
  { lesson_id: "wisk1b", day: 0, period: 1, room_id: "r1" },
  { lesson_id: "ned1b", day: 0, period: 0, room_id: "r1" },
  { lesson_id: "ned1b", day: 0, period: 2, room_id: "r1" },
  { lesson_id: "lo1a", day: 0, period: 5, room_id: "r1" },
  { lesson_id: "wisk1a", day: 1, period: 0, room_id: "r1" },
];

test("de dag van de week volgt de dagindeling; het weekend valt erbuiten", () => {
  const data = school();
  assert.equal(dayIndexOf(data.grid, monday), 0);
  assert.equal(dayIndexOf(data.grid, "2027-03-05"), 4);
  assert.equal(dayIndexOf(data.grid, "2027-03-06"), null);
  assert.equal(dayIndexOf(data.grid, "geen datum"), null);
});

test("op een vrije namiddag, in een vakantie of op een gesloten lesuur is er geen les", () => {
  const data = school({ grid: { ...school().grid, holidays: [{ name: "Studiedag", start: "2027-03-02", end: "2027-03-02", part: "namiddag" }] } });
  assert.equal(schoolOpen(data, monday, 5), true);
  assert.equal(schoolOpen(data, "2027-03-03", 5), false, "woensdagnamiddag is gesloten");
  assert.equal(schoolOpen(data, "2027-03-02", 1), true);
  assert.equal(schoolOpen(data, "2027-03-02", 5), false, "studiedag in de namiddag");
});

test("de lessen van een datum: alleen die weekdag, in volgorde, en alleen de juiste week", () => {
  const data = school({ lessons: [...school().lessons, lesson("bio1a", "Biologie", ["chris"], ["1a"], { week: "B" })] });
  const withB = [...placements, { lesson_id: "bio1a", day: 0, period: 6, room_id: "r1" }];
  const grid = { ...data.grid, a_week_start: monday };
  const a = { ...data, grid };
  assert.equal(weekOn(a, monday), "A");
  assert.equal(weekOn(a, "2027-03-08"), "B");
  assert.deepEqual(
    lessonsOn(a, withB, monday).map((x) => `${x.lesson.id}@${x.placement.period}`),
    ["wisk1a@0", "ned1b@0", "frans1a@1", "wisk1b@1", "ned1b@2", "lo1a@5"],
  );
  assert.ok(lessonsOn(a, withB, "2027-03-08").some((x) => x.lesson.id === "bio1a"), "in week B staat biologie er wel bij");
  assert.equal(weekOn(school(), monday), null, "zonder A- en B-weken");
});

test("een afwezigheid in de voormiddag raakt alleen de lessen van de voormiddag", () => {
  const data = school();
  const absences = [{ teacherId: "an", part: "voormiddag" as const, note: "" }];
  assert.equal(absentAt(data.grid, absences, "an", 3), true);
  assert.equal(absentAt(data.grid, absences, "an", 4), false);
  const affected = affectedLessons(data, placements, monday, absences);
  assert.deepEqual(
    affected.map((a) => `${a.lesson.id}@${a.period}`),
    ["wisk1a@0", "frans1a@1"],
  );
  assert.deepEqual(affected[1].othersPresent, ["dirk"], "de begeleider blijft bij Frans");
  const els = affectedLessons(data, placements, monday, [{ teacherId: "els", part: "voormiddag", note: "" }]);
  assert.equal(els.length, 0, "LO staat in de namiddag");
});

test("kandidaten: wie dan lesgeeft of afwezig is valt weg, wie de klas kent en een springuur heeft staat bovenaan", () => {
  const data = school();
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const [wisk] = affectedLessons(data, placements, monday, absences);
  const list = candidatesFor(data, placements, monday, wisk, absences, []);
  const names = list.map((c) => c.teacher.name);
  assert.ok(!names.includes("An"), "An is afwezig");
  assert.ok(!names.includes("Chris"), "Chris geeft dan les in 1B");
  // Dirk kent 1A (Frans), Els kent 1A (LO), Bert geeft wiskunde.
  assert.equal(list[0].teacher.name, "Dirk");
  assert.deepEqual(list.find((c) => c.teacher.id === "bert")?.reasons, ["is die dag op school", "geeft dit vak"]);
  assert.deepEqual(list.find((c) => c.teacher.id === "els")?.reasons, ["is die dag op school", "kent de klas"]);
});

test("de begeleider die al bij de les staat, kan de klas meteen overnemen", () => {
  const data = school();
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const frans = affectedLessons(data, placements, monday, absences).find((a) => a.lesson.id === "frans1a")!;
  const [first] = candidatesFor(data, placements, monday, frans, absences, []);
  assert.equal(first.teacher.id, "dirk");
  assert.ok(first.reasons.includes("staat al bij deze les"));
});

test("een springuur telt mee, en wie vandaag al vervangt zakt", () => {
  const data = school();
  // Chris heeft les op uur 0 en 2: op uur 1 een springuur.
  const absences = [{ teacherId: "bert", part: null, note: "" }];
  const [wisk1b] = affectedLessons(data, placements, monday, absences);
  const list = candidatesFor(data, placements, monday, wisk1b, absences, []);
  const chris = list.find((c) => c.teacher.id === "chris")!;
  assert.ok(chris.reasons.includes("heeft dan een springuur"));
  assert.equal(list[0].teacher.id, "chris");
  const busy: Substitution[] = [{ lessonId: "x", period: 4, kind: "vervanger", substituteId: "chris", note: "" }];
  const after = candidatesFor(data, placements, monday, wisk1b, absences, busy).find((c) => c.teacher.id === "chris")!;
  assert.equal(after.score, chris.score - 2);
  assert.ok(after.reasons.includes("doet vandaag al 1 vervanging"));
  // Op hetzelfde uur al ergens anders ingezet: geen kandidaat meer.
  const sameHour: Substitution[] = [{ lessonId: "x", period: 1, kind: "vervanger", substituteId: "chris", note: "" }];
  assert.ok(!candidatesFor(data, placements, monday, wisk1b, absences, sameHour).some((c) => c.teacher.id === "chris"));
});

test("onbeschikbaar of liever niet: wie niet kan valt weg, een wens kost punten", () => {
  const base = school();
  const data = {
    ...base,
    teachers: base.teachers.map((t) =>
      t.id === "els" ? { ...t, unavailable: [{ day: 0, period: 0 }] } : t.id === "bert" ? { ...t, wishes: [{ slot: { day: 0, period: 0 }, weight: 1 }] } : t,
    ),
  } as SchoolData;
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const [wisk] = affectedLessons(data, placements, monday, absences);
  const list = candidatesFor(data, placements, monday, wisk, absences, []);
  assert.ok(!list.some((c) => c.teacher.id === "els"));
  assert.ok(list.find((c) => c.teacher.id === "bert")!.reasons.includes("liever niet op dit uur"));
});

test("beslissingen voor lessen die niet meer geraakt worden, vallen weg", () => {
  const data = school();
  const affected = affectedLessons(data, placements, monday, [{ teacherId: "an", part: null, note: "" }]);
  const decided: Substitution[] = [
    { lessonId: "wisk1a", period: 0, kind: "opvang", substituteId: null, note: "" },
    { lessonId: "wisk1b", period: 1, kind: "vervalt", substituteId: null, note: "" },
  ];
  assert.deepEqual(relevantSubstitutions(affected, decided).map((s) => s.lessonId), ["wisk1a"]);
});

test("de volgende lesdag slaat het weekend en vakanties over", () => {
  const data = school({ grid: { ...school().grid, holidays: [{ name: "Krokus", start: "2027-03-08", end: "2027-03-12" }] } });
  assert.equal(nextSchoolDay(data, "2027-03-05"), "2027-03-15");
  assert.equal(nextSchoolDay(data, "2027-03-15", -1), "2027-03-05");
  assert.equal(nextSchoolDay(data, monday), "2027-03-02");
});

test("wat de browser stuurt, wordt nagekeken", () => {
  const data = school();
  const ok = cleanSubstitutionDay(data, {
    absences: [
      { teacherId: "an", part: "voormiddag", note: " ziek " },
      { teacherId: "an", part: null, note: "dubbel" },
    ],
    substitutions: [
      { lessonId: "wisk1a", period: 0, kind: "vervanger", substituteId: "bert", note: "" },
      { lessonId: "frans1a", period: 1, kind: "vervalt", substituteId: "dirk", note: "" },
    ],
  });
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.absences, [{ teacherId: "an", part: "voormiddag", note: "ziek" }]);
  assert.equal(ok.value.substitutions[1].substituteId, null, "een les die wegvalt heeft geen vervanger");

  const bad = (input: unknown) => {
    const r = cleanSubstitutionDay(data, input);
    return r.ok ? null : r.error;
  };
  assert.equal(bad(null), "De vervangingen konden niet gelezen worden.");
  assert.equal(bad({ absences: [{ teacherId: "zoe" }] }), "Een van de afwezige leerkrachten bestaat niet meer.");
  assert.equal(bad({ substitutions: [{ lessonId: "wisk1a", period: 0, kind: "vervanger" }] }), "Kies wie de les overneemt.");
  assert.equal(bad({ substitutions: [{ lessonId: "weg", period: 0, kind: "opvang" }] }), "Die les bestaat niet meer.");
  assert.equal(bad({ substitutions: [{ lessonId: "wisk1a", period: 9, kind: "opvang" }] }), "Dat lesuur bestaat niet.");
  assert.equal(bad({ substitutions: [{ lessonId: "wisk1a", period: 0, kind: "toString" }] }), "Kies een vervanger, opvang of dat de les wegvalt.");
  assert.equal(bad({ absences: [{ teacherId: "an", note: "x".repeat(201) }] }), "Een opmerking is langer dan 200 tekens.");
});

test("botsingen: een vervanger die zelf lesgeeft, afwezig is of twee keer op hetzelfde uur staat", () => {
  const data = school();
  const absences = [{ teacherId: "an", part: null, note: "" }, { teacherId: "els", part: null, note: "" }];
  const clashes = substitutionClashes(data, placements, monday, {
    absences,
    substitutions: [
      { lessonId: "wisk1a", period: 0, kind: "vervanger", substituteId: "chris", note: "" },
      { lessonId: "frans1a", period: 1, kind: "vervanger", substituteId: "els", note: "" },
      { lessonId: "lo1a", period: 5, kind: "vervanger", substituteId: "bert", note: "" },
    ],
  });
  assert.equal(clashes.get("wisk1a@0"), "Chris geeft dan zelf les.");
  assert.equal(clashes.get("frans1a@1"), "Els is zelf afwezig.");
  assert.equal(clashes.has("lo1a@5"), false);
  const twice = substitutionClashes(data, placements, monday, {
    absences: [{ teacherId: "an", part: null, note: "" }, { teacherId: "bert", part: null, note: "" }],
    substitutions: [
      { lessonId: "frans1a", period: 1, kind: "vervanger", substituteId: "els", note: "" },
      { lessonId: "wisk1b", period: 1, kind: "opvang", substituteId: "els", note: "" },
    ],
  });
  assert.equal(twice.get("frans1a@1"), "Els staat dan al bij een andere les.");
});

test("wat een leerkracht zelf ziet: de lessen die hij of zij overneemt of die wegvallen", () => {
  const data = school();
  const day = {
    absences: [{ teacherId: "an", part: null, note: "" }],
    substitutions: [{ lessonId: "wisk1a", period: 0, kind: "vervanger" as const, substituteId: "els", note: "" }],
  };
  const affected = affectedLessons(data, placements, monday, day.absences);
  assert.deepEqual(substitutionsFor("els", affected, day).map((x) => x.affected.lesson.id), ["wisk1a"]);
  assert.deepEqual(substitutionsFor("an", affected, day).map((x) => x.affected.lesson.id), ["wisk1a", "frans1a"]);
  assert.deepEqual(substitutionsFor("dirk", affected, day).map((x) => x.affected.lesson.id), ["frans1a"]);
  assert.deepEqual(substitutionsFor("bert", affected, day), []);
});

test("voorstellen invullen: de beste kandidaat per lesuur, nooit twee keer dezelfde op hetzelfde uur", () => {
  const data = school();
  const absences = [{ teacherId: "an", part: null, note: "" }, { teacherId: "bert", part: null, note: "" }];
  const kept: Substitution = { lessonId: "wisk1a", period: 0, kind: "opvang", substituteId: null, note: "studie" };
  const day = suggestSubstitutions(data, placements, monday, { absences, substitutions: [kept] });
  assert.deepEqual(day.substitutions[0], kept, "een beslissing blijft staan");
  const atOne = day.substitutions.filter((s) => s.period === 1);
  assert.equal(atOne.length, 2);
  assert.notEqual(atOne[0].substituteId, atOne[1].substituteId);
  assert.equal(day.substitutions.find((s) => s.lessonId === "frans1a")?.substituteId, "dirk", "de begeleider neemt Frans over");
  assert.equal(substitutionClashes(data, placements, monday, day).size, 0);
});

// Toezichten: voor de eerste les aan de poort (An), speeltijd na het 2de lesuur op de speelplaats (An en Chris).
const dutyPlan: DutyPlan = {
  posts: [
    { id: "poort", name: "Poort", needed: 1, breaks: [] },
    { id: "speel", name: "Speelplaats", needed: 2, breaks: [] },
  ],
  assignments: [
    { postId: "poort", day: 0, after: -1, teacherIds: ["an"] },
    { postId: "speel", day: 0, after: 1, teacherIds: ["an", "chris"] },
    { postId: "speel", day: 0, after: 3, teacherIds: ["els"] },
  ],
};
const withBreaks = () => {
  const data = school();
  data.grid = { ...data.grid, breaks_after: [1] };
  return data;
};

test("toezichten van afwezigen: voor de eerste les en tijdens de speeltijd, niet in de namiddag", () => {
  const data = withBreaks();
  const all = affectedDuties(data, dutyPlan, monday, [{ teacherId: "an", part: null, note: "" }]);
  assert.deepEqual(
    all.map((d) => [d.post.name, d.after, d.absent, d.present]),
    [
      ["Poort", -1, ["an"], []],
      ["Speelplaats", 1, ["an"], ["chris"]],
    ],
  );
  assert.equal(affectedDuties(data, dutyPlan, monday, [{ teacherId: "an", part: "namiddag", note: "" }]).length, 0);
  // De middagpauze ligt tussen voormiddag en namiddag: wie de namiddag afwezig is, mist ze.
  assert.equal(affectedDuties(data, dutyPlan, monday, [{ teacherId: "els", part: "namiddag", note: "" }]).length, 1);
  assert.equal(affectedDuties(data, dutyPlan, "2027-03-02", [{ teacherId: "an", part: null, note: "" }]).length, 0, "op dinsdag heeft An geen toezicht");
});

test("wie een toezicht kan overnemen: aanwezig, niet al bij dat toezicht, niet al elders op die pauze", () => {
  const data = withBreaks();
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const [poort, speel] = affectedDuties(data, dutyPlan, monday, absences);
  const day = { absences, substitutions: [], duties: [{ postId: "poort", after: 1, substituteId: "bert" }] };
  const names = dutySubstituteCandidates(data, placements, dutyPlan, monday, speel, day).map((c) => c.teacher.id);
  assert.ok(!names.includes("an") && !names.includes("chris"), "An is afwezig, Chris staat er al");
  assert.ok(!names.includes("bert"), "Bert neemt op die pauze al een ander toezicht over");
  assert.ok(dutySubstituteCandidates(data, placements, dutyPlan, monday, poort, day).some((c) => c.teacher.id === "chris"));
  assert.deepEqual(relevantDutySubstitutions([poort], [{ postId: "poort", after: -1, substituteId: "chris" }, { postId: "x", after: 0, substituteId: null }]), [
    { postId: "poort", after: -1, substituteId: "chris" },
  ]);
});

test("een leerkracht ziet ook de toezichten die hij of zij overneemt of mist", () => {
  const data = withBreaks();
  const row = {
    date: monday,
    absences: [{ teacherId: "an", part: null, note: "" }],
    substitutions: [],
    duties: [{ postId: "poort", after: -1, substituteId: "chris" }],
  };
  const chris = mineFrom(data, placements, "chris", [row], dutyPlan).filter((m) => m.duty);
  assert.deepEqual(chris.map((m) => [m.duty?.postName, m.role]), [["Poort", "overnemen"]]);
  const an = mineFrom(data, placements, "an", [row], dutyPlan).filter((m) => m.duty);
  assert.deepEqual(an.map((m) => [m.duty?.postName, m.role, m.substituteId]), [["Poort", "afwezig", "chris"], ["Speelplaats", "afwezig", null]]);
  assert.equal(mineFrom(data, placements, "an", [row]).filter((m) => m.duty).length, 0, "zonder toezichtrooster geen toezichten");
});

test("toezichten in wat de browser stuurt", () => {
  const data = school();
  const ok = cleanSubstitutionDay(data, { absences: [], duties: [{ postId: "poort", after: -1, substituteId: "bert" }, { postId: "poort", after: -1, substituteId: "els" }, { after: 2 }] });
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.duties, [{ postId: "poort", after: -1, substituteId: "bert" }]);
  const bad = cleanSubstitutionDay(data, { duties: [{ postId: "poort", after: -1, substituteId: "zoe" }] });
  assert.ok(!bad.ok && bad.error === "Die leerkracht bestaat niet meer.");
});

test("wat een vervanger in de mail krijgt, en wie er iets nieuws bij krijgt", () => {
  const data = withBreaks();
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const before = substituteItems(data, placements, monday, { absences, substitutions: [], duties: [] }, dutyPlan);
  assert.equal(before.size, 0);
  const day = {
    absences,
    substitutions: [
      { lessonId: "wisk1a", period: 0, kind: "vervanger" as const, substituteId: "bert", note: "taak in de map" },
      { lessonId: "frans1a", period: 1, kind: "opvang" as const, substituteId: "dirk", note: "" },
    ],
    duties: [{ postId: "poort", after: -1, substituteId: "bert" }],
  };
  const items = substituteItems(data, placements, monday, day, dutyPlan);
  assert.deepEqual(items.get("bert")?.map((i) => i.text), ["1ste lesuur (1): Wiskunde 1A in Lokaal 1 (taak in de map)", "Voor de eerste les: toezicht op Poort"]);
  assert.deepEqual(items.get("dirk")?.map((i) => i.text), ["2de lesuur (2): opvang van Frans 1A in Lokaal 1"]);
  assert.deepEqual(newSubstitutes(before, items).sort(), ["bert", "dirk"]);
  assert.deepEqual(newSubstitutes(items, items), [], "nog eens bewaren stuurt geen mail");
  const swapped = substituteItems(data, placements, monday, { ...day, substitutions: [day.substitutions[0], { ...day.substitutions[1], substituteId: "els" }] }, dutyPlan);
  assert.deepEqual(newSubstitutes(items, swapped), ["els"]);
});

test("eerlijk over de weken heen: wie onlangs vaak overnam, zakt in de lijst", () => {
  const data = school();
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const [wisk] = affectedLessons(data, placements, monday, absences);
  const order = (earlier?: Map<string, number>) => candidatesFor(data, placements, monday, wisk, absences, [], earlier).map((c) => c.teacher.id);
  const before = order();
  assert.ok(before.indexOf("els") < before.indexOf("bert"), "Els kent de klas");
  const after = candidatesFor(data, placements, monday, wisk, absences, [], new Map([["els", 2]]));
  assert.ok(after.findIndex((c) => c.teacher.id === "bert") < after.findIndex((c) => c.teacher.id === "els"));
  assert.ok(after.find((c) => c.teacher.id === "els")!.reasons.includes("nam de voorbije 4 weken al 2 keer over"));
  const capped = candidatesFor(data, placements, monday, wisk, absences, [], new Map([["els", 40]])).find((c) => c.teacher.id === "els")!;
  assert.equal(capped.score, 5 - 4, "hoogstens 4 punten minder");
});

test("telling over het schooljaar: lessen, opvang, toezichten en dagen; geen afwezigheden", () => {
  const sub = (substituteId: string | null, kind: Substitution["kind"] = "vervanger"): Substitution => ({ lessonId: "x", period: 0, kind, substituteId, note: "" });
  const days = [
    { date: "2027-02-01", substitutions: [sub("els"), sub("bert", "opvang"), sub(null, "vervalt")], duties: [{ postId: "p", after: 1, substituteId: "els" }] },
    { date: "2027-02-22", substitutions: [sub("els")], duties: null },
    { date: "2027-03-01", substitutions: [sub("bert")], duties: [{ postId: "p", after: 1, substituteId: null }] },
  ];
  assert.deepEqual(substitutionTally(days), [
    { teacherId: "els", lessons: 2, opvang: 0, duties: 1, days: 2 },
    { teacherId: "bert", lessons: 1, opvang: 1, duties: 0, days: 2 },
  ]);
  // De voorbije vier weken voor 1 maart, zonder 1 maart zelf en zonder toezichten.
  assert.deepEqual([...recentCounts(days, "2027-03-01")], [["els", 2], ["bert", 1]]);
  assert.deepEqual([...recentCounts(days, "2027-03-02")], [["bert", 1], ["els", 1]], "1 februari valt buiten de vier weken");
  assert.equal(schoolYearStart("2027-03-01"), "2026-09-01");
  assert.equal(schoolYearStart("2026-09-01"), "2026-09-01");
  assert.equal(schoolYearStart("2026-08-31"), "2025-09-01");
});

test("voorstellen invullen neemt ook de toezichten van afwezigen mee", () => {
  const data = withBreaks();
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const day = suggestSubstitutions(data, placements, monday, { absences, substitutions: [], duties: [] }, new Map(), dutyPlan);
  const duties = day.duties ?? [];
  assert.deepEqual(duties.map((d) => d.postId).sort(), ["poort", "speel"]);
  assert.ok(duties.every((d) => d.substituteId && d.substituteId !== "an"));
  assert.ok(duties.find((d) => d.postId === "speel")!.substituteId !== "chris", "Chris staat er al");
  const kept = suggestSubstitutions(data, placements, monday, { absences, substitutions: [], duties: [{ postId: "poort", after: -1, substituteId: null }] }, new Map(), dutyPlan);
  assert.deepEqual(kept.duties?.[0], { postId: "poort", after: -1, substituteId: null }, "een beslissing blijft staan");
});

test("begeleiding op een dag: vervalt als de begeleider afwezig of de klas weg is, en wie begeleidt vervangt niet", () => {
  const data = school();
  const carePlan = { items: [{ id: "k", staffId: "els", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }], slots: [{ itemId: "k", day: 0, period: 1 }] };
  const free = careOn(data, carePlan, monday, []);
  assert.deepEqual(free.cancelled, []);
  assert.deepEqual([...free.busy], ["els@1"]);
  const away = careOn(data, carePlan, monday, [{ teacherId: "els", part: null, note: "" }]);
  assert.equal(away.cancelled[0].why, "begeleider afwezig");
  assert.equal(away.busy.size, 0);
  const trip = careOn({ ...data, grid: { ...data.grid, holidays: [{ name: "Uitstap", start: monday, end: monday, class_ids: ["1a"] }] } }, carePlan, monday, []);
  assert.equal(trip.cancelled[0].why, "klas niet op school");
  assert.equal(careOn(data, carePlan, "2027-03-02", []).busy.size, 0, "op dinsdag geen begeleiding");
  // Een begeleiding die pas later begint, telt die maandag nog niet: de begeleider is vrij.
  assert.equal(careOn(data, { ...carePlan, items: [{ ...carePlan.items[0], from: "2099-01-01" }] }, monday, []).busy.size, 0);
  // J.D. is op maandag op stage: de begeleiding vervalt en Els is vrij. Een andere leerling of een andere klas telt niet.
  const stage = (label: string, classId: string, start: string, weekdays: number[]) => ({
    placements: [{ id: "s", label, classId, place: "Bakkerij", town: "Gent", start, end: "2027-06-30", weekdays, mentorId: null, visits: 0, length: 1 }],
    visits: [],
  });
  const onStage = careOn(data, carePlan, monday, [], stage("j.d.", "1a", "2027-01-04", [0]));
  assert.equal(onStage.cancelled[0].why, "leerling op stage");
  assert.equal(onStage.busy.size, 0);
  assert.deepEqual([...careOn(data, carePlan, monday, [], stage("K.L.", "1a", "2027-01-04", [0])).busy], ["els@1"]);
  assert.deepEqual([...careOn(data, carePlan, monday, [], stage("J.D.", "1a", "2027-01-04", [1])).busy], ["els@1"], "stage op dinsdag");
  assert.deepEqual([...careOn(data, carePlan, monday, [], stage("J.D.", "1a", "2027-06-01", [0])).busy], ["els@1"], "stage begint later");
  // Els kent 1A; met begeleiding op dat uur staat ze niet bij de kandidaten.
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const [wisk] = affectedLessons(data, placements, monday, absences);
  assert.ok(candidatesFor(data, placements, monday, wisk, absences, []).some((c) => c.teacher.id === "els"));
  const busy = new Set([`els@${wisk.period}`]);
  assert.ok(!candidatesFor(data, placements, monday, wisk, absences, [], new Map(), busy).some((c) => c.teacher.id === "els"));
});

test("meerdere dagen afwezig: de lesdagen erna tot en met de einddatum, zonder weekend", () => {
  const data = school();
  // Vrijdag 5 maart tot dinsdag 9 maart: maandag 8 en dinsdag 9.
  assert.deepEqual(schoolDaysAfter(data, "2027-03-05", "2027-03-09"), ["2027-03-08", "2027-03-09"]);
  assert.deepEqual(schoolDaysAfter(data, "2027-03-05", "2027-03-07"), [], "alleen weekend");
  assert.equal(schoolDaysAfter(data, "2027-03-01", "2027-12-31").length, 30, "hoogstens 30 lesdagen");
  const day = { absences: [{ teacherId: "an", part: "voormiddag" as const, note: "" }], substitutions: [] };
  assert.equal(withAbsence(day, { teacherId: "an", part: null, note: "x" }), day, "wie er al staat, blijft zoals hij stond");
  assert.equal(withAbsence(day, { teacherId: "bert", part: null, note: "" }).absences.length, 2);
});

test("de week in één oogopslag: afwezigen en wat nog open is per lesdag", () => {
  const data = school({ grid: { ...school().grid, holidays: [{ name: "Studiedag", start: "2027-03-04", end: "2027-03-04" }] } });
  const days = [
    { date: monday, absences: [{ teacherId: "an", part: null, note: "" }], substitutions: [{ lessonId: "wisk1a", period: 0, kind: "vervalt" as const, substituteId: null, note: "" }], duties: [] },
    { date: "2027-03-02", absences: [{ teacherId: "bert", part: null, note: "" }], substitutions: [], duties: [] },
  ];
  const week = weekSummary(data, placements, "2027-03-03", days, null);
  assert.deepEqual(week.map((d) => d.date), ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05"]);
  // Maandag: An is afwezig, wiskunde vervalt, Frans (met Dirk erbij) is nog open.
  assert.deepEqual(week[0], { date: monday, school: true, absent: 1, openLessons: 1, openDuties: 0 });
  // Dinsdag: Bert heeft die dag geen les.
  assert.deepEqual(week[1], { date: "2027-03-02", school: true, absent: 1, openLessons: 0, openDuties: 0 });
  assert.equal(week[3].school, false, "studiedag");
  assert.deepEqual(weekDates(data, "2027-03-07"), weekDates(data, monday), "zondag hoort bij de week ervoor");
});

test("zelf gemeld: blijft bewaard, en intrekken kan zolang de roostermaker niets regelde", () => {
  const data = school();
  const clean = cleanSubstitutionDay(data, { absences: [{ teacherId: "an", part: null, note: "", self: true }, { teacherId: "bert", part: null, note: "", self: "ja" }], substitutions: [] });
  assert.ok(clean.ok);
  assert.equal(clean.value.absences[0].self, true);
  assert.equal(clean.value.absences[1].self, undefined, "alleen true telt");

  const own = { absences: [{ teacherId: "an", part: null, note: "", self: true }], substitutions: [], duties: [] };
  assert.equal(canWithdrawOwnAbsence(data, placements, monday, own, "an", null), null);
  assert.match(canWithdrawOwnAbsence(data, placements, monday, own, "bert", null) ?? "", /niet afwezig/);
  const byPlanner = { ...own, absences: [{ teacherId: "an", part: null, note: "" }] };
  assert.match(canWithdrawOwnAbsence(data, placements, monday, byPlanner, "an", null) ?? "", /roostermaker meldde/);
  const arranged = { ...own, substitutions: [{ lessonId: "wisk1a", period: 0, kind: "vervalt" as const, substituteId: null, note: "" }] };
  assert.match(canWithdrawOwnAbsence(data, placements, monday, arranged, "an", null) ?? "", /al geregeld/);
});

test("meerdere dagen in één keer aanvullen: eerlijk over de dagen heen, wat beslist is blijft", () => {
  const data = school();
  const absences = [{ teacherId: "an", part: null, note: "" }];
  const tuesday = "2027-03-02";
  // Alleen dinsdag: Dirk is de beste. Samen met maandag nam Dirk al twee lessen over, dus nu Els.
  assert.equal(suggestSubstitutions(data, placements, tuesday, { absences, substitutions: [] }).substitutions[0].substituteId, "dirk");
  const result = suggestForDays(
    data,
    placements,
    [
      { date: tuesday, day: { absences, substitutions: [] } },
      { date: monday, day: { absences, substitutions: [] } },
    ],
    [],
    null,
    null,
  );
  assert.deepEqual(result.map((r) => [r.date, r.filled, r.open]), [
    [monday, 2, 0],
    [tuesday, 1, 0],
  ]);
  assert.equal(result[1].day.substitutions[0].substituteId, "els");
  // Een dag die al geregeld is, blijft zoals hij is; de geschiedenis telt mee.
  const kept: Substitution = { lessonId: "wisk1a", period: 0, kind: "opvang", substituteId: null, note: "" };
  const again = suggestForDays(data, placements, [{ date: tuesday, day: { absences, substitutions: [kept] } }], [{ date: monday, substitutions: result[0].day.substitutions }], null, null);
  assert.deepEqual([again[0].filled, again[0].open, again[0].day.substitutions], [0, 0, [kept]]);
  assert.equal(openOnDay(data, placements, monday, { absences, substitutions: [] }, null), 2);
});

test("opdrachten voor de vervanger: bij de afwezige, nagekeken, in de mail en bij Mijn dag", () => {
  const data = school();
  const tasks = [
    { lessonId: "wisk1a", period: 0, text: "  Werkbundel blz. 12  " },
    { lessonId: "bestaat-niet", period: 0, text: "weg" },
    { lessonId: "wisk1a", period: 0, text: "dubbel" },
    { lessonId: "frans1a", period: 1, text: "" },
  ];
  const clean = cleanSubstitutionDay(data, { absences: [{ teacherId: "an", part: null, note: "", tasks }], substitutions: [] });
  assert.ok(clean.ok);
  assert.deepEqual(clean.value.absences[0].tasks, [{ lessonId: "wisk1a", period: 0, text: "Werkbundel blz. 12" }]);
  assert.equal(cleanSubstitutionDay(data, { absences: [{ teacherId: "an", part: null, note: "", tasks: [{ lessonId: "wisk1a", period: 0, text: "x".repeat(501) }] }], substitutions: [] }).ok, false);
  const day = { ...clean.value, substitutions: [{ lessonId: "wisk1a", period: 0, kind: "vervanger" as const, substituteId: "els", note: "" }] };
  assert.equal(taskFor(day, "wisk1a", 0), "Werkbundel blz. 12");
  assert.equal(taskFor(day, "wisk1a", 1), "");
  const items = substituteItems(data, placements, monday, day, null).get("els")!;
  assert.match(items[0].text, /\. Opdracht: Werkbundel blz\. 12$/);
  assert.deepEqual(
    ownAffected(data, placements, monday, day, "an").map((x) => [x.lessonId, x.period, x.task]),
    [
      ["wisk1a", 0, "Werkbundel blz. 12"],
      ["frans1a", 1, ""],
    ],
  );
  assert.deepEqual(withTasks({ teacherId: "an", part: null, note: "", tasks: [{ lessonId: "x", period: 0, text: "y" }] }, []), { teacherId: "an", part: null, note: "" });
  const els = myDay(data, placements, "els", monday, { day, duties: null, care: null, bookings: [] }).entries.find((e) => e.kind === "overname")!;
  assert.match(els.note, /Opdracht: Werkbundel blz\. 12$/);
});

test("een interim neemt alle lessen en toezichten over op de uren dat die kan", () => {
  const data = withBreaks();
  const empty: SubstitutionDay = { absences: [], substitutions: [], duties: [] };
  // Els heeft maandag pas les in het 6de lesuur: ze neemt alles van An over.
  const els = withInterim(data, placements, monday, empty, { teacherId: "an", note: "" }, "els", dutyPlan);
  assert.deepEqual(els.day.absences, [{ teacherId: "an", part: null, note: "", interimId: "els" }]);
  assert.deepEqual(
    els.day.substitutions.map((s) => [s.lessonId, s.period, s.kind, s.substituteId]),
    [
      ["wisk1a", 0, "vervanger", "els"],
      ["frans1a", 1, "vervanger", "els"],
    ],
  );
  assert.deepEqual(els.day.duties?.map((d) => [d.postId, d.after, d.substituteId]), [["poort", -1, "els"], ["speel", 1, "els"]]);
  assert.equal(els.filled, 2 + (els.day.duties?.length ?? 0));
  // Chris geeft zelf les in het 1ste lesuur: die les blijft open.
  const chris = withInterim(data, placements, monday, empty, { teacherId: "an", note: "" }, "chris");
  assert.deepEqual(chris.day.substitutions.map((s) => s.lessonId), ["frans1a"]);
  assert.equal(chris.open, 1);
  // Een collega die al als vervanger stond, maakt plaats voor de interim.
  const bert: Substitution = { lessonId: "wisk1a", period: 0, kind: "vervanger", substituteId: "bert", note: "taak" };
  const over = withInterim(data, placements, monday, { absences: [{ teacherId: "an", part: null, note: "" }], substitutions: [bert] }, { teacherId: "an", note: "" }, "els");
  assert.deepEqual(over.day.substitutions.find((s) => s.lessonId === "wisk1a"), { ...bert, substituteId: "els" });
  assert.equal(over.filled, 2);
  // Opvang of een les die wegvalt blijft; een halve dag blijft een halve dag.
  const kept: Substitution = { lessonId: "wisk1a", period: 0, kind: "opvang", substituteId: null, note: "" };
  const half = withInterim(data, placements, monday, { absences: [{ teacherId: "an", part: "voormiddag", note: "x" }], substitutions: [kept] }, { teacherId: "an", note: "" }, "els");
  assert.deepEqual(half.day.absences, [{ teacherId: "an", part: "voormiddag", note: "x", interimId: "els" }]);
  assert.deepEqual(half.day.substitutions[0], kept);
  assert.equal(half.filled, 1);
  // De interim blijft bewaard, maar niet als die de afwezige zelf is of niet bestaat.
  const clean = (interimId: string) => cleanSubstitutionDay(data, { absences: [{ teacherId: "an", part: null, note: "", interimId }], substitutions: [] });
  const kept2 = clean("els");
  assert.equal(kept2.ok && kept2.value.absences[0].interimId, "els");
  const self = clean("an");
  assert.equal(self.ok && self.value.absences[0].interimId, undefined);
  const gone = clean("niemand");
  assert.equal(gone.ok && gone.value.absences[0].interimId, undefined);
});

test("een interim telt niet mee bij wie het meest overnam", () => {
  const absences = [{ teacherId: "an", part: null, note: "", interimId: "els" }];
  const substitutions: Substitution[] = [
    { lessonId: "wisk1a", period: 0, kind: "vervanger", substituteId: "els", note: "" },
    { lessonId: "ned1b", period: 2, kind: "opvang", substituteId: "bert", note: "" },
  ];
  const duties = [{ postId: "poort", after: -1, substituteId: "els" }];
  assert.deepEqual(
    substitutionTally([{ date: monday, absences, substitutions, duties }]).map((r) => r.teacherId),
    ["bert"],
  );
});

test("wie iets niet meer overneemt: weg, naar iemand anders, maar niet van vervanging naar opvang", () => {
  const before = new Map([
    ["bert", [{ key: "les:wisk1a@0:vervanger", text: "1ste lesuur: Wiskunde 1A" }, { key: "toezicht:poort@-1", text: "voor de eerste les: toezicht" }]],
    ["els", [{ key: "les:frans1a@1:vervanger", text: "2de lesuur: Frans 1A" }]],
  ]);
  const after = new Map([
    ["bert", [{ key: "les:wisk1a@0:opvang" }]],
    ["chris", [{ key: "les:frans1a@1:vervanger" }]],
  ]);
  const lost = lostSubstitutes(before, after);
  assert.deepEqual([...lost].map(([id, items]) => [id, items.map((i) => i.text)]), [
    ["bert", ["voor de eerste les: toezicht"]],
    ["els", ["2de lesuur: Frans 1A"]],
  ]);
});
