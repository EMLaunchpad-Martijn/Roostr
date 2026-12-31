import assert from "node:assert/strict";
import { test } from "node:test";
import cases from "./fixtures/solver-parity.json";
import { compareSchedules } from "./compare";
import { careIcs, dutyIcs, parseTime, periodTimes, rosterIcs, schoolYearEnd } from "./ical";
import { moveLesson } from "./schedule-check";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

const { school, placements } = (cases as unknown as { school: SchoolData; placements: Placement[] }[])[0];
const today = new Date(2026, 11, 17); // donderdag 17 december 2026

test("beginuren in verschillende schrijfwijzen", () => {
  assert.equal(parseTime("8.25"), 505);
  assert.equal(parseTime("08:25"), 505);
  assert.equal(parseTime("13u45"), 825);
  assert.equal(parseTime("9u"), 540);
  assert.equal(parseTime("3de uur"), null);
  assert.equal(parseTime("25.00"), null);
});

test("een les loopt tot het volgende lesuur, of 50 minuten voor een pauze", () => {
  const times = periodTimes(["8.25", "9.15", "10.20", "11.10"]);
  assert.deepEqual(times[0], { start: 505, end: 555 });
  assert.deepEqual(times[1], { start: 555, end: 605 }); // 10.20 is na een speeltijd: te ver, dus 50 minuten
  assert.deepEqual(times[3], { start: 670, end: 720 });
});

test("het schooljaar loopt tot 30 juni", () => {
  assert.equal(schoolYearEnd(today).toISOString().slice(0, 10), "2027-06-30");
  assert.equal(schoolYearEnd(new Date(2027, 2, 1)).toISOString().slice(0, 10), "2027-06-30");
});

test("agenda van een klas: wekelijkse afspraken vanaf deze week, een blokuur is één afspraak", () => {
  const result = rosterIcs(school, placements, "klas", "1a", today);
  assert.ok(result.ok);
  const { ics } = result;
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("X-WR-CALNAME:Lesrooster 1A"));
  assert.ok(ics.includes("BEGIN:VTIMEZONE"));
  // 32 lesuren, plus 5 omdat Latijn en STEM (keuzevakken) tegelijk staan, min 1 per blokuur (LO en Techniek).
  assert.equal(result.events, 35);
  assert.equal(ics.split("BEGIN:VEVENT").length - 1, 35);
  assert.ok(ics.includes("RRULE:FREQ=WEEKLY;UNTIL=20270630T215959Z"));
  // De week van 17 december 2026 begint op maandag 14 december.
  const starts = [...ics.matchAll(/DTSTART;TZID=Europe\/Brussels:(\d{8})T(\d{6})/g)].map((m) => m[1]);
  assert.ok(starts.every((d) => d >= "20261214" && d <= "20261218"));
  // Het blokuur LO duurt twee lesuren.
  const lo = ics.split("BEGIN:VEVENT").find((e) => e.includes("SUMMARY:LO"))!;
  const [, from] = /DTSTART[^:]*:\d{8}T(\d{4})/.exec(lo)!;
  const [, to] = /DTEND[^:]*:\d{8}T(\d{4})/.exec(lo)!;
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(2));
  const loAt = placements.filter((p) => p.lesson_id === school.lessons.find((l) => l.subject === "LO" && l.class_ids.includes("1a"))!.id);
  const times = periodTimes(school.grid.periods);
  const [first, second] = loAt.map((p) => p.period).sort((a, b) => a - b);
  assert.equal(minutes(to) - minutes(from), times[second]!.end - times[first]!.start);
  assert.ok(ics.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75));
});

test("agenda van een leerkracht noemt de klas, en zonder beginuren komt er een duidelijke melding", () => {
  const teacher = rosterIcs(school, placements, "leerkracht", "peeters", today);
  assert.ok(teacher.ok && teacher.ics.includes("SUMMARY:Wiskunde 1A"));
  const noTimes = { ...school, grid: { ...school.grid, periods: school.grid.periods.map((_, i) => `Lesuur ${i + 1}`) } };
  const failed = rosterIcs(noTimes, placements, "klas", "1a", today);
  assert.ok(!failed.ok && /beginuur/.test(failed.error));
});

test("twee roosters vergelijken", () => {
  const same = compareSchedules(school, placements, placements);
  assert.deepEqual([same.movedHours, same.roomChanges, same.changes.length], [0, 0, 0]);

  const source = placements.find((p) => p.lesson_id === "engels-1a")!;
  const target = placements.find((p) => p.lesson_id === "geschiedenis-1a")!;
  const moved = moveLesson(school, placements, source, { day: target.day, period: target.period }).placements;
  const diff = compareSchedules(school, placements, moved);
  assert.equal(diff.movedHours, 2);
  assert.deepEqual(diff.changes.map((c) => c.label).sort(), ["Engels (1A)", "Geschiedenis (1A)"]);
  const engels = diff.changes.find((c) => c.lessonId === "engels-1a")!;
  assert.equal(engels.before.length, 1);
  assert.match(engels.after[0], /het \d(ste|de) uur$/);
  assert.equal(diff.before.penalty, 0);
});

test("toezichten en begeleiding in de agenda: tijdens de pauze en het lesuur, zonder vakanties", () => {
  const school = {
    grid: {
      days: ["ma", "di"],
      periods: ["8.25", "9.15", "10.20"],
      closed: [],
      breaks_after: [1],
      lunch_after: 2,
      holidays: [
        { name: "Kerstvakantie", start: "2026-12-21", end: "2027-01-01" },
        { name: "Uitstap 1A", start: "2027-01-05", end: "2027-01-05", class_ids: ["1a"] },
      ],
    },
    teachers: [{ id: "an", name: "An", unavailable: [], wishes: [] }],
    classes: [{ id: "1a", name: "1A", size: 8, unavailable: [] }],
    rooms: [],
    lessons: [],
  } as unknown as SchoolData;
  const duties = dutyIcs(
    school,
    {
      posts: [{ id: "sp", name: "Speelplaats", needed: 1, breaks: [] }],
      assignments: [
        { postId: "sp", day: 0, after: -1, teacherIds: ["an"] },
        { postId: "sp", day: 1, after: 1, teacherIds: ["an"] },
        { postId: "sp", day: 1, after: -1, teacherIds: ["bert"] },
      ],
    },
    "an",
    today,
  );
  assert.ok(duties.ok);
  assert.equal(duties.events, 2);
  assert.match(duties.ics, /X-WR-CALNAME:Toezichten An/);
  assert.match(duties.ics, /DTSTART;TZID=Europe\/Brussels:\d{8}T081000\r\nDTEND;TZID=Europe\/Brussels:\d{8}T082500/);
  assert.match(duties.ics, /DTSTART;TZID=Europe\/Brussels:\d{8}T100500\r\nDTEND;TZID=Europe\/Brussels:\d{8}T102000/);
  assert.match(duties.ics, /SUMMARY:Toezicht Speelplaats/);
  assert.match(duties.ics, /EXDATE;TZID=Europe\/Brussels:20261221T081000/, "geen toezicht in de kerstvakantie");

  const care = careIcs(
    school,
    { items: [{ id: "k", staffId: "an", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }], slots: [{ itemId: "k", day: 1, period: 0 }] },
    "an",
    today,
  );
  assert.ok(care.ok);
  assert.match(care.ics, /SUMMARY:Begeleiding J\.D\. \(1A\)/);
  assert.match(care.ics, /T082500\r\nDTEND;TZID=Europe\/Brussels:\d{8}T091500/);
  assert.match(care.ics, /EXDATE;TZID=Europe\/Brussels:20270105T082500/, "1A is dan op uitstap");
  // Een begeleiding die maar een tijd loopt: de reeks begint en eindigt binnen die datums.
  const period = careIcs(
    school,
    { items: [{ id: "k", staffId: "an", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [], from: "2027-02-01", until: "2027-03-31" }], slots: [{ itemId: "k", day: 1, period: 0 }] },
    "an",
    today,
  );
  assert.ok(period.ok);
  assert.match(period.ics, /DTSTART;TZID=Europe\/Brussels:20270202T082500/);
  assert.match(period.ics, /UNTIL=20270330T215959Z/);
  const noTimes = careIcs({ ...school, grid: { ...school.grid, periods: ["1", "2", "3"] } }, { items: [{ id: "k", staffId: "an", label: "J.D.", classIds: ["1a"], sessions: 1, avoid: [] }], slots: [{ itemId: "k", day: 1, period: 0 }] }, "an", today);
  assert.equal(noTimes.ok, false);
});
