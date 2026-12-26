import assert from "node:assert/strict";
import { test } from "node:test";
import { rosterCsv } from "./export";
import { rosterIcs } from "./ical";
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";
import { aWeekStart, busiestWeekHours, inWeek, parseWeek, usesWeeks, weekCount, weekOfDate, weeksOf, weeksOverlap } from "./weeks";
import { rosterSheets } from "./workbook";

const school = (): SchoolData => ({
  grid: { days: ["Maandag", "Dinsdag"], periods: ["8.25", "9.15", "10.20"], closed: [] },
  teachers: [
    { id: "an", name: "An", unavailable: [], wishes: [] },
    { id: "bert", name: "Bert", unavailable: [], wishes: [] },
  ],
  classes: [{ id: "1a", name: "1A", size: 20 }],
  rooms: [{ id: "k1", name: "K1", type: "klas", capacity: 25 }],
  lessons: [
    { id: "wis", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
    { id: "aard", subject: "Aardrijkskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas", week: "A" },
    { id: "gesch", subject: "Geschiedenis", teacher_ids: ["bert"], class_ids: ["1a"], hours: 1, room_type: "klas", week: "B" },
  ],
});
const roster: Placement[] = [
  { lesson_id: "wis", day: 0, period: 0, room_id: "k1" },
  { lesson_id: "gesch", day: 0, period: 1, room_id: "k1" },
  { lesson_id: "aard", day: 0, period: 1, room_id: "k1" },
  { lesson_id: "wis", day: 1, period: 0, room_id: "k1" },
];

test("welke weken een school heeft en wanneer lessen botsen", () => {
  const ab = school();
  assert.equal(usesWeeks(ab), true);
  assert.deepEqual(weeksOf(ab), ["A", "B"]);
  const [wis, aard, gesch] = ab.lessons;
  assert.deepEqual([inWeek(wis, "A"), inWeek(aard, "A"), inWeek(gesch, "A"), inWeek(gesch, null)], [true, true, false, true]);
  assert.deepEqual([weekCount(ab, wis), weekCount(ab, aard)], [2, 1]);
  assert.deepEqual([weeksOverlap(aard, gesch), weeksOverlap(aard, wis), weeksOverlap(aard, aard)], [false, true, true]);
  // De klas heeft 4 lesopdracht-uren, maar in elke week maar 3.
  assert.equal(busiestWeekHours(ab.lessons), 3);

  const plain = { ...ab, lessons: ab.lessons.map((l) => ({ ...l, week: null })) };
  assert.equal(usesWeeks(plain), false);
  assert.deepEqual(weeksOf(plain), [null]);
  assert.equal(weekCount(plain, plain.lessons[0]), 1);
  assert.equal(busiestWeekHours(plain.lessons), 4);
  assert.equal(busiestWeekHours([]), 0);
});

test("een cluster telt één keer in de drukste week", () => {
  const lessons = [
    { hours: 2, cluster: "keuze", week: null },
    { hours: 2, cluster: "keuze", week: null },
    { hours: 1, cluster: null, week: "A" as const },
  ];
  assert.equal(busiestWeekHours(lessons, true), 3);
  assert.equal(busiestWeekHours(lessons), 5);
});

test("de week in gewone taal herkennen", () => {
  assert.deepEqual(["A", "b", "week A", "B-week", "Week b", "a."].map(parseWeek), ["A", "B", "A", "B", "B", "A"]);
  assert.deepEqual(["", "elke week", "Elke", "wekelijks", "A+B"].map(parseWeek), [null, null, null, null, null]);
  assert.deepEqual(["C", "1", "om de 3 weken"].map(parseWeek), [undefined, undefined, undefined]);
});

test("welke kalenderweek een A-week is", () => {
  // Zonder keuze: de week van 1 september (dinsdag 1 september 2026, dus maandag 31 augustus) is een A-week.
  assert.equal(aWeekStart({}, new Date(2026, 11, 17)).toISOString().slice(0, 10), "2026-08-31");
  assert.equal(weekOfDate({}, new Date(2026, 8, 3)), "A");
  assert.equal(weekOfDate({}, new Date(2026, 8, 7)), "B");
  assert.equal(weekOfDate({}, new Date(2026, 8, 13)), "B"); // zondag hoort bij de week van de maandag ervoor
  assert.equal(weekOfDate({}, new Date(2026, 8, 14)), "A");
  // In het voorjaar telt nog altijd 1 september van het vorige kalenderjaar.
  assert.equal(aWeekStart({}, new Date(2027, 2, 10)).toISOString().slice(0, 10), "2026-08-31");
  // Met een eigen dag: de week van die dag is een A-week, ook voor weken ervoor.
  const grid = { a_week_start: "2026-12-16" };
  assert.equal(aWeekStart(grid).toISOString().slice(0, 10), "2026-12-14");
  assert.equal(weekOfDate(grid, new Date(2026, 11, 17)), "A");
  assert.equal(weekOfDate(grid, new Date(2026, 11, 21)), "B");
  assert.equal(weekOfDate(grid, new Date(2026, 11, 7)), "B");
  assert.equal(weekOfDate(grid, new Date(2026, 10, 30)), "A");
  // Een onzinnige datum telt niet.
  assert.equal(aWeekStart({ a_week_start: "2026-02-31" }, new Date(2026, 11, 17)).toISOString().slice(0, 10), "2026-08-31");
});

test("agenda: een A-les en een B-les komen om de twee weken, elk in hun eigen week", () => {
  const ab = school();
  ab.grid.a_week_start = "2026-12-14";
  const today = new Date(2026, 11, 17); // donderdag in een A-week
  const result = rosterIcs(ab, roster, "klas", "1a", today);
  assert.ok(result.ok);
  const events = result.ics.split("BEGIN:VEVENT").slice(1).map((e) => e.replace(/\r\n /g, ""));
  const of = (subject: string) => events.filter((e) => e.includes(`SUMMARY:${subject}`));
  assert.equal(events.length, 4);
  // Elke week: gewoon wekelijks vanaf deze week.
  assert.match(of("Wiskunde")[0], /DTSTART;TZID=Europe\/Brussels:20261214T082500/);
  assert.match(of("Wiskunde")[0], /RRULE:FREQ=WEEKLY;UNTIL=/);
  // Week A is nu: de A-les begint deze week, de B-les volgende week, allebei om de twee weken.
  assert.match(of("Aardrijkskunde")[0], /DTSTART;TZID=Europe\/Brussels:20261214T091500/);
  assert.match(of("Aardrijkskunde")[0], /RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=/);
  assert.match(of("Aardrijkskunde")[0], /DESCRIPTION:An\\nKlas 1A\\nWeek A\r\n/);
  assert.match(of("Geschiedenis")[0], /DTSTART;TZID=Europe\/Brussels:20261221T091500/);
  assert.match(of("Geschiedenis")[0], /RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=/);

  // Een week later is het omgekeerd.
  const later = rosterIcs(ab, roster, "klas", "1a", new Date(2026, 11, 22));
  assert.ok(later.ok);
  const unfolded = later.ics.replace(/\r\n /g, "");
  assert.match(unfolded, /DTSTART;TZID=Europe\/Brussels:20261221T091500\r\nDTEND[^\r]*\r\nRRULE:FREQ=WEEKLY;INTERVAL=2[^\r]*\r\nSUMMARY:Geschiedenis/);
  assert.match(unfolded, /DTSTART;TZID=Europe\/Brussels:20261228T091500\r\nDTEND[^\r]*\r\nRRULE:FREQ=WEEKLY;INTERVAL=2[^\r]*\r\nSUMMARY:Aardrijkskunde/);
});

test("export: de week staat in de CSV en in de werkmap, alleen als de school weken gebruikt", () => {
  const ab = school();
  const csv = rosterCsv(ab, roster).split("\r\n");
  assert.equal(csv[0], "\uFEFFDag;Lesuur;Tijd;Vak;Klas;Leerkracht;Lokaal;Week");
  assert.equal(csv[1], "Maandag;1;8.25;Wiskunde;1A;An;K1;elke week");
  assert.ok(csv.includes("Maandag;2;9.15;Aardrijkskunde;1A;An;K1;A"));
  assert.ok(csv.includes("Maandag;2;9.15;Geschiedenis;1A;Bert;K1;B"));

  const [list, perClass] = rosterSheets(ab, roster);
  assert.deepEqual(list.rows[0].map((c) => (c && typeof c === "object" ? c.value : c)).at(-1), "Week");
  // Het gedeelde lesuur: eerst de A-les, dan de B-les, elk met de week erboven.
  const shared = perClass.rows[3][1];
  assert.equal(shared && typeof shared === "object" ? shared.value : shared, "Week A\nAardrijkskunde\nAn\nK1\n\nWeek B\nGeschiedenis\nBert\nK1");

  const plain = { ...ab, lessons: ab.lessons.map((l) => ({ ...l, week: null })) };
  assert.ok(rosterCsv(plain, roster).startsWith("\uFEFFDag;Lesuur;Tijd;Vak;Klas;Leerkracht;Lokaal\r\n"));
  assert.equal(rosterSheets(plain, roster)[0].rows[0].length, 7);
});
