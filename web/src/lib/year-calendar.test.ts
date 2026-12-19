import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyCouncilPlan } from "./councils";
import { emptyExamPlan } from "./exams";
import { yearIcs } from "./ical";
import { emptyParentEvening } from "./parent-evening";
import type { SchoolData } from "./school-schema";
import type { Teacher } from "./types";
import { monthWeeks, schoolDayCount, schoolYearMonths, yearAgenda, yearEvents } from "./year-calendar";

const teacher = (id: string, name: string): Teacher => ({ id, name, unavailable: [], wishes: [] });

function school(): SchoolData {
  return {
    grid: {
      days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"],
      periods: ["8.25", "9.15"],
      closed: [],
      holidays: [
        { name: "Kerstvakantie", start: "2026-12-21", end: "2027-01-01" },
        { name: "Pedagogische studiedag", start: "2026-10-14", end: "2026-10-14", part: "namiddag" },
        { name: "Stage", start: "2027-02-01", end: "2027-02-28", class_ids: ["1b"], weekdays: [3] },
        { name: "Zomervakantie vorig jaar", start: "2026-07-01", end: "2026-08-31" },
      ],
    },
    teachers: [teacher("an", "An"), teacher("bert", "Bert")],
    classes: [
      { id: "1a", name: "1A", size: 10 },
      { id: "1b", name: "1B", size: 10 },
    ],
    rooms: [],
    lessons: [
      { id: "w1a", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 4, room_type: "klas" },
      { id: "n1b", subject: "Nederlands", teacher_ids: ["bert"], class_ids: ["1b"], hours: 4, room_type: "klas" },
    ],
  } as SchoolData;
}

const input = () => ({
  councils: {
    ...emptyCouncilPlan(),
    sessions: [{ id: "s1", date: "2026-12-16", start: "13:00", end: "16:00" }],
    slots: [{ classId: "1a", sessionId: "s1", index: 0 }],
  },
  evening: {
    ...emptyParentEvening(),
    date: "2027-01-14",
    families: [{ id: "f", label: "J.P.", classId: "1b", teacherIds: ["bert"], prefer: null }],
    meetings: [{ familyId: "f", teacherId: "bert", index: 0 }],
  },
  exams: {
    ...emptyExamPlan(),
    moments: [
      { id: "m1", date: "2026-12-14", part: "voormiddag" as const },
      { id: "m2", date: "2026-12-15", part: "voormiddag" as const },
    ],
    exams: [
      { id: "e1", subject: "Wiskunde", classIds: ["1a"], hours: 4 },
      { id: "e2", subject: "Nederlands", classIds: ["1b"], hours: 4 },
    ],
    slots: [
      { examId: "e1", momentId: "m1" },
      { examId: "e2", momentId: "m2" },
    ],
    duties: [{ momentId: "m2", classId: "1b", teacherId: "an" }],
  },
});

test("de jaarkalender: vrije dagen per lesdag, de rest per dag, en wat een leerkracht aangaat", () => {
  const s = school();
  const events = yearEvents(s, input(), 2026, "an");
  // Kerstvakantie: tien lesdagen (geen weekends); de zomer van vorig jaar valt buiten het schooljaar.
  const christmas = events.filter((e) => e.title === "Kerstvakantie");
  assert.equal(christmas.length, 10);
  assert.ok(christmas.every((e) => e.wholeDay));
  assert.equal(events.some((e) => e.title.startsWith("Zomervakantie")), false);
  // Een halve dag en een stage op donderdag voor 1B: geen hele vrije dag.
  const study = events.find((e) => e.title === "Pedagogische studiedag")!;
  assert.deepEqual([study.wholeDay, study.detail], [false, "namiddag vrij"]);
  const stage = events.filter((e) => e.title === "Stage");
  assert.deepEqual(stage.map((e) => e.date), ["2027-02-04", "2027-02-11", "2027-02-18", "2027-02-25"]);
  assert.equal(stage[0].detail, "vrij voor 1B");
  // Examens per dag: An heeft maandag haar eigen examen en dinsdag toezicht.
  const exams = events.filter((e) => e.kind === "examen");
  assert.deepEqual(exams.map((e) => [e.date, e.detail, e.mine]), [
    ["2026-12-14", "1A; jouw examen Wiskunde 1A", true],
    ["2026-12-15", "1B; toezicht 1B", true],
  ]);
  const council = events.find((e) => e.kind === "klassenraad")!;
  assert.deepEqual([council.detail, council.mine], ["13.00 tot 16.00 uur; jouw klassen: 1A", true]);
  const evening = events.find((e) => e.kind === "oudercontact")!;
  assert.equal(evening.mine, false, "An heeft geen gesprekken");
  assert.equal(yearEvents(s, input(), 2026, "bert").find((e) => e.kind === "oudercontact")!.detail, "17.00 tot 20.00 uur; 1 gesprek voor jou");
  // Zonder leerkracht: niets is "mine", en geen namen van leerlingen of gezinnen.
  const all = yearEvents(s, input(), 2026);
  assert.ok(all.every((e) => !e.mine));
  assert.ok(!JSON.stringify(all).includes("J.P."));
});

test("de lijst, de maanden, het aantal lesdagen en het agendabestand", () => {
  const s = school();
  const events = yearEvents(s, input(), 2026, "an");
  const agenda = yearAgenda(s, events, 2026);
  assert.deepEqual(
    agenda.map((a) => [a.from, a.until, a.kind]),
    [
      ["2026-10-14", "2026-10-14", "vrij"],
      ["2026-12-14", "2026-12-15", "examen"],
      ["2026-12-16", "2026-12-16", "klassenraad"],
      ["2026-12-21", "2027-01-01", "vrij"],
      ["2027-01-14", "2027-01-14", "oudercontact"],
      ["2027-02-01", "2027-02-28", "vrij"],
    ],
  );
  assert.equal(agenda[1].detail, "2 examendagen, 2 voor jou");
  assert.deepEqual([agenda[0].detail, agenda[3].detail, agenda[5].detail], ["Namiddag vrij", "Hele school vrij", "Vrij voor 1B, telkens op donderdag"]);
  assert.deepEqual(schoolYearMonths(2026)[0], { year: 2026, month: 8 });
  assert.deepEqual(schoolYearMonths(2026).at(-1), { year: 2027, month: 5 });
  // September 2026 begint op een dinsdag.
  const weeks = monthWeeks(2026, 8, 5);
  assert.deepEqual(weeks[0], [null, "2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04"]);
  assert.equal(weeks.at(-1)!.at(2), "2026-09-30");
  // Lesdagen van 1 september 2026 tot 30 juni 2027 zonder de kerstvakantie (halve dagen en stage tellen mee).
  const weekdays = 217;
  assert.equal(schoolDayCount(s, events, 2026), weekdays - 10);
  // Agenda: de kerstvakantie is één afspraak van een hele dag tot en met 1 januari.
  const ics = yearIcs("Testschool 2026-2027", agenda, events, new Date(Date.UTC(2026, 8, 1)));
  assert.ok(ics.ok);
  assert.match(ics.ics, /DTSTART;VALUE=DATE:20261221\r\nDTEND;VALUE=DATE:20270102\r\nSUMMARY:Kerstvakantie/);
  assert.match(ics.ics, /DTSTART;TZID=Europe\/Brussels:20261216T130000/);
  assert.equal((ics.ics.match(/SUMMARY:Kerstvakantie/g) ?? []).length, 1);
});
