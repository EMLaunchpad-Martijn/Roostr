import assert from "node:assert/strict";
import { test } from "node:test";
import { lessonLoss, lessonLossSheets, lossShare, lostHours } from "./lesson-loss";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

const data = {
  grid: { days: ["ma", "di", "wo", "do", "vr"], periods: ["8.30", "9.20"], closed: [], lunch_after: 1, holidays: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
    { id: "cas", name: "Cas", unavailable: [], wishes: [] },
  ],
  classes: [
    { id: "1a", name: "1A", size: 8, unavailable: [] },
    { id: "1b", name: "1B", size: 8, unavailable: [] },
  ],
  rooms: [{ id: "r1", name: "A101", capacity: 20, type: "klas" }],
  lessons: [
    { id: "wisk", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 5, room_type: "klas" },
    { id: "lo", subject: "LO", teacher_ids: ["bert", "cas"], class_ids: ["1a", "1b"], hours: 5, room_type: "klas" },
  ],
} as unknown as SchoolData;
// Elke dag: 1ste uur wiskunde (1A), 2de uur LO (1A en 1B samen, twee leerkrachten).
const placements: Placement[] = [0, 1, 2, 3, 4].flatMap((day) => [
  { lesson_id: "wisk", day, period: 0, room_id: "r1" },
  { lesson_id: "lo", day, period: 1, room_id: "r1" },
]);

test("lesuitval per maand, klas en vak, tegenover wat gepland was", () => {
  // Maandag 1 maart 2027 tot vrijdag 5 maart: 10 lesuren voor 1A, 5 voor 1B.
  const days = [
    // Maandag: An afwezig, wiskunde valt weg.
    { date: "2027-03-01", absences: [{ teacherId: "an", part: null, note: "" }], substitutions: [{ lessonId: "wisk", period: 0, kind: "vervalt" as const, substituteId: null, note: "" }] },
    // Dinsdag: An afwezig, studie. Bert afwezig, maar Cas is er (niets beslist): LO gaat door.
    {
      date: "2027-03-02",
      absences: [
        { teacherId: "an", part: null, note: "" },
        { teacherId: "bert", part: null, note: "" },
      ],
      substitutions: [{ lessonId: "wisk", period: 0, kind: "opvang" as const, substituteId: "cas", note: "" }],
    },
    // Woensdag: An afwezig, Bert vervangt. Bert en Cas allebei afwezig, niets beslist.
    {
      date: "2027-03-03",
      absences: [
        { teacherId: "an", part: null, note: "" },
        { teacherId: "cas", part: null, note: "" },
        { teacherId: "bert", part: "namiddag" as const, note: "" },
      ],
      substitutions: [{ lessonId: "wisk", period: 0, kind: "vervanger" as const, substituteId: "bert", note: "" }],
    },
  ];
  const loss = lessonLoss(data, () => placements, days, "2027-03-01", "2027-03-05");
  assert.deepEqual(loss.total, { planned: 10, affected: 5, vervanger: 3, opvang: 1, vervalt: 1, open: 0 });
  assert.equal(loss.daysWithAbsences, 3);
  const a = loss.classes.find((c) => c.label === "1A")!.counts;
  assert.deepEqual(a, { planned: 10, affected: 5, vervanger: 3, opvang: 1, vervalt: 1, open: 0 });
  assert.equal(lostHours(a), 2);
  assert.equal(lossShare(a), "20,0 %");
  assert.deepEqual(loss.classes.find((c) => c.label === "1B")!.counts, { planned: 5, affected: 2, vervanger: 2, opvang: 0, vervalt: 0, open: 0 });
  assert.deepEqual(loss.months.map((m) => [m.label, m.counts.planned]), [["maart", 10]]);
  assert.deepEqual(loss.subjects.map((s) => s.label), ["Wiskunde", "LO"], "het vak met de meeste uitval eerst");
});

test("open: niets beslist en geen collega bij de les", () => {
  const days = [
    {
      date: "2027-03-03",
      absences: [
        { teacherId: "bert", part: null, note: "" },
        { teacherId: "cas", part: null, note: "" },
      ],
      substitutions: [],
    },
  ];
  const loss = lessonLoss(data, () => placements, days, "2027-03-03", "2027-03-03");
  assert.deepEqual(loss.total, { planned: 2, affected: 1, vervanger: 0, opvang: 0, vervalt: 0, open: 1 });
});

test("examendagen tellen niet als gepland voor die klas; zonder rooster telt niets", () => {
  const exams = {
    name: "Examens",
    moments: [{ id: "m", date: "2027-03-01", part: "voormiddag" as const }],
    perDay: 1,
    exams: [{ id: "e", subject: "Wiskunde", classIds: ["1a"], hours: 2 }],
    slots: [{ examId: "e", momentId: "m" }],
  };
  assert.equal(lessonLoss(data, () => placements, [], "2027-03-01", "2027-03-01", exams).total.planned, 1, "alleen LO voor 1B");
  assert.equal(lessonLoss(data, () => [], [], "2027-03-01", "2027-03-05").total.planned, 0);
});

test("de lesuitval als Excel: drie bladen", () => {
  const loss = lessonLoss(data, () => placements, [], "2027-03-01", "2027-03-05");
  const sheets = lessonLossSheets(loss);
  assert.deepEqual(sheets.map((s) => s.name), ["Per maand", "Per klas", "Per vak"]);
  assert.deepEqual(sheets[0].rows.at(-1), ["Totaal", 10, 0, 0, 0, 0, 0, 0, "0,0 %"]);
});
