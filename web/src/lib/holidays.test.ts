import assert from "node:assert/strict";
import { test } from "node:test";
import {
  describePeriod,
  easter,
  flemishHolidays,
  classesOf,
  freeAt,
  freeDay,
  freeFor,
  holidaysOf,
  isHolidayWeek,
  isoDate,
  lastMorningPeriod,
  mergeHolidays,
  parseDate,
  parseDayPart,
  partOfPeriod,
  schoolYearStart,
  scopeLabel,
  upcomingHoliday,
  weekdaysLabel,
  weekdaysOf,
} from "./holidays";
import { parseClassScope, parseWeekdays } from "./import";
import { clearSchoolData, removeClass } from "./school-edit";
import { affectedLessons, lessonsOn, nextSchoolDay } from "./substitutions";
import { rosterIcs, toSeries } from "./ical";
import { applyImport, guessMapping } from "./import";
import { parseSchoolData, type SchoolData } from "./school-schema";
import type { Holiday, Placement } from "./types";
import { weekOfDate } from "./weeks";
import { planWorkbook, applyWorkbook, schoolSheets } from "./workbook";
import { readWorkbook } from "./xlsx-read";
import { writeWorkbook } from "./xlsx-write";

const byName = (list: Holiday[]) => Object.fromEntries(list.map((h) => [h.name, `${h.start} ${h.end}`]));
const utc = (text: string) => new Date(`${text}T00:00:00Z`);

test("Pasen valt op de juiste zondag", () => {
  assert.equal(isoDate(easter(2026)), "2026-04-05");
  assert.equal(isoDate(easter(2027)), "2027-03-28");
  assert.equal(isoDate(easter(2028)), "2028-04-16");
  assert.equal(isoDate(easter(2030)), "2030-04-21");
});

test("de Vlaamse schoolvakanties van 2026-2027", () => {
  assert.deepEqual(byName(flemishHolidays(2026)), {
    Herfstvakantie: "2026-11-02 2026-11-08", // 1 november is een zondag: vanaf 2 november
    Wapenstilstand: "2026-11-11 2026-11-11",
    Kerstvakantie: "2026-12-21 2027-01-03",
    Krokusvakantie: "2027-02-08 2027-02-14",
    Paasvakantie: "2027-03-29 2027-04-11", // Pasen in maart: vanaf de maandag na Pasen; paasmaandag valt erin
    "Dag van de Arbeid": "2027-05-01 2027-05-01",
    "Hemelvaart en de dag erna": "2027-05-06 2027-05-07",
    Pinkstermaandag: "2027-05-17 2027-05-17",
    Zomervakantie: "2027-07-01 2027-08-31",
  });
});

test("de regels kloppen ook voor de volgende schooljaren", () => {
  const y27 = byName(flemishHolidays(2027));
  assert.equal(y27.Herfstvakantie, "2027-11-01 2027-11-07");
  assert.equal(y27.Kerstvakantie, "2027-12-27 2028-01-09"); // 25 december op een zaterdag: de maandag erna
  assert.equal(y27.Krokusvakantie, "2028-02-28 2028-03-05");
  assert.equal(y27.Paasvakantie, "2028-04-03 2028-04-16"); // Pasen na 15 april: tweede maandag vóór Pasen
  assert.equal(y27.Paasmaandag, "2028-04-17 2028-04-17");
  assert.equal(y27["Hemelvaart en de dag erna"], "2028-05-25 2028-05-26");

  const y28 = byName(flemishHolidays(2028));
  assert.equal(y28.Herfstvakantie, "2028-10-30 2028-11-05");
  assert.equal(y28.Kerstvakantie, "2028-12-25 2029-01-07");
  assert.equal(y28.Krokusvakantie, "2029-02-12 2029-02-18");
  assert.equal(y28.Paasvakantie, "2029-04-02 2029-04-15"); // eerste maandag van april
  assert.equal(y28.Paasmaandag, undefined);

  const y29 = byName(flemishHolidays(2029));
  assert.equal(y29.Herfstvakantie, "2029-10-29 2029-11-04");
  assert.equal(y29.Kerstvakantie, "2029-12-24 2030-01-06");
  assert.equal(y29.Krokusvakantie, "2030-03-04 2030-03-10");
  assert.equal(y29.Paasvakantie, "2030-04-08 2030-04-21");
  assert.equal(y29.Paasmaandag, "2030-04-22 2030-04-22");
  assert.equal(y29["Hemelvaart en de dag erna"], "2030-05-30 2030-05-31");
});

test("het schooljaar begint in augustus te tellen", () => {
  assert.equal(schoolYearStart(new Date(2026, 11, 17)), 2026);
  assert.equal(schoolYearStart(new Date(2027, 5, 30)), 2026);
  assert.equal(schoolYearStart(new Date(2027, 7, 1)), 2027);
});

test("datums zoals mensen en Excel ze schrijven", () => {
  assert.equal(parseDate("2/11/2026"), "2026-11-02");
  assert.equal(parseDate("02-11-26"), "2026-11-02");
  assert.equal(parseDate("2.11.2026"), "2026-11-02");
  assert.equal(parseDate("2026-11-02"), "2026-11-02");
  assert.equal(parseDate("2 november 2026"), "2026-11-02");
  assert.equal(parseDate("ma 2 nov 2026"), "2026-11-02");
  assert.equal(parseDate("Maandag 2 nov. 2026"), "2026-11-02");
  assert.equal(parseDate("31/2/2027"), null);
  assert.equal(parseDate("11/13/2026"), null); // dag vóór maand
  assert.equal(parseDate("herfst"), null);
  assert.equal(parseDate(""), null);
});

test("een periode in woorden", () => {
  assert.equal(describePeriod({ start: "2026-11-11", end: "2026-11-11" }), "op woensdag 11 november 2026");
  assert.equal(describePeriod({ start: "2026-11-02", end: "2026-11-08" }), "van 2 tot en met 8 november 2026");
  assert.equal(describePeriod({ start: "2027-03-29", end: "2027-04-11" }), "van 29 maart tot en met 11 april 2027");
  assert.equal(describePeriod({ start: "2026-12-21", end: "2027-01-03" }), "van 21 december 2026 tot en met 3 januari 2027");
});

test("vrije dagen en vakantieweken", () => {
  const holidays = flemishHolidays(2026);
  assert.equal(freeDay(holidays, utc("2026-11-04"))?.name, "Herfstvakantie");
  assert.equal(freeDay(holidays, utc("2026-11-11"))?.name, "Wapenstilstand");
  assert.equal(freeDay(holidays, utc("2026-11-12")), undefined);
  assert.ok(isHolidayWeek(holidays, utc("2026-11-02")));
  assert.ok(isHolidayWeek(holidays, utc("2026-12-28")));
  // Eén vrije dag maakt van de week geen vakantieweek; de week van 1 september ook niet.
  assert.ok(!isHolidayWeek(holidays, utc("2026-11-09")));
  assert.ok(!isHolidayWeek(holidays, utc("2027-05-03")));
  assert.ok(!isHolidayWeek(flemishHolidays(2025), utc("2026-08-31")));
  assert.ok(!isHolidayWeek([], utc("2026-11-02")));
});

test("schoolvakanties invullen verdubbelt niets en houdt eigen vrije dagen", () => {
  const own: Holiday = { name: "Pedagogische studiedag", start: "2026-10-14", end: "2026-10-14" };
  const once = mergeHolidays([own], flemishHolidays(2026));
  assert.equal(once.length, 10);
  assert.equal(once[0].name, "Pedagogische studiedag");
  assert.deepEqual(mergeHolidays(once, flemishHolidays(2026)), once);
  // Ongeldige periodes tellen niet mee.
  assert.deepEqual(holidaysOf({ holidays: [{ name: "fout", start: "2026-11-08", end: "2026-11-02" }, own] }), [own]);
});

test("wat er nu of binnenkort vrij is", () => {
  const holidays = flemishHolidays(2026);
  assert.deepEqual(upcomingHoliday(holidays, utc("2026-12-17")), { holiday: holidays.find((h) => h.name === "Kerstvakantie"), now: false });
  assert.equal(upcomingHoliday(holidays, utc("2026-12-24"))?.now, true);
  assert.equal(upcomingHoliday(holidays, utc("2026-09-15")), null);
});

// ── A- en B-weken rond vakanties ────────────────────────────────────────────

test("week A en B: vakantieweken tellen mee of niet, naar keuze van de school", () => {
  const holidays = flemishHolidays(2026);
  const calendar = { a_week_start: "2026-10-19", holidays };
  // Kalenderweken: 19/10 A, 26/10 B, 2/11 (herfst) A, 9/11 B.
  assert.equal(weekOfDate(calendar, new Date(2026, 9, 26)), "B");
  assert.equal(weekOfDate(calendar, new Date(2026, 10, 9)), "B");
  // Lesweken: 19/10 A, 26/10 B, herfstvakantie telt niet, 9/11 A.
  const skipping = { ...calendar, ab_skip_holidays: true };
  assert.equal(weekOfDate(skipping, new Date(2026, 9, 26)), "B");
  assert.equal(weekOfDate(skipping, new Date(2026, 10, 9)), "A");
  assert.equal(weekOfDate(skipping, new Date(2026, 10, 16)), "B");
  // In de vakantieweek zelf: de week van de eerstvolgende lesweek.
  assert.equal(weekOfDate(skipping, new Date(2026, 10, 4)), "A");
  // Twee weken kerstvakantie verschuiven niets ten opzichte van elkaar: 14/12 B, dan 4/1 A.
  assert.equal(weekOfDate(skipping, new Date(2026, 11, 14)), "B");
  assert.equal(weekOfDate(skipping, new Date(2027, 0, 4)), "A");
  // Terugtellen vóór de gekozen A-week werkt ook.
  assert.equal(weekOfDate(skipping, new Date(2026, 9, 12)), "B");
  // Zonder vakanties in de lijst verandert de keuze niets.
  assert.equal(weekOfDate({ a_week_start: "2026-10-19", ab_skip_holidays: true }, new Date(2026, 10, 9)), "B");
});

// ── De agenda ───────────────────────────────────────────────────────────────

const school = (): SchoolData & { name: string } => ({
  name: "Testschool",
  grid: { days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"], periods: ["8.25", "9.15"], closed: [] },
  teachers: [{ id: "an", name: "An", unavailable: [], wishes: [] }],
  classes: [{ id: "1a", name: "1A", size: 20 }],
  rooms: [{ id: "k1", name: "K1", type: "klas", capacity: 30 }],
  lessons: [
    { id: "wis", subject: "Wiskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 2, room_type: "klas" },
    { id: "aard", subject: "Aardrijkskunde", teacher_ids: ["an"], class_ids: ["1a"], hours: 1, room_type: "klas", week: "A" },
  ],
});
const roster: Placement[] = [
  { lesson_id: "wis", day: 0, period: 0, room_id: "k1" },
  { lesson_id: "wis", day: 2, period: 0, room_id: "k1" },
  { lesson_id: "aard", day: 0, period: 1, room_id: "k1" },
];
const eventsOf = (ics: string, subject: string) =>
  ics
    .replace(/\r\n /g, "")
    .split("BEGIN:VEVENT")
    .slice(1)
    .filter((e) => e.includes(`SUMMARY:${subject}`));
const dates = (event: string, field: string) => [...event.matchAll(new RegExp(`${field}[^:\\r]*:(\\d{8})`, "g"))].map((m) => m[1]);

test("lesdagen worden reeksen met uitzonderingen; een verschoven ritme begint een nieuwe reeks", () => {
  const day = (text: string) => utc(text);
  const weekly = toSeries([day("2026-10-19"), day("2026-10-26"), day("2026-11-09"), day("2026-11-16")], 7);
  assert.equal(weekly.length, 1);
  assert.deepEqual(weekly[0].skipped.map(isoDate), ["2026-11-02"]);
  const shifted = toSeries([day("2026-10-19"), day("2026-11-09"), day("2026-11-23")], 14);
  assert.deepEqual(shifted.map((s) => s.dates.map(isoDate)), [["2026-10-19"], ["2026-11-09", "2026-11-23"]]);
});

test("agenda: vakanties en vrije dagen worden overgeslagen", () => {
  const s = school();
  s.grid.holidays = flemishHolidays(2026);
  const result = rosterIcs(s, roster, "klas", "1a", new Date(2026, 9, 20)); // dinsdag 20 oktober 2026
  assert.ok(result.ok);
  const [monday] = eventsOf(result.ics, "Wiskunde").filter((e) => e.includes("DTSTART;TZID=Europe/Brussels:20261019"));
  // Maandag: geen les in de herfst-, kerst-, krokus- en paasvakantie en op pinkstermaandag.
  assert.deepEqual(dates(monday, "EXDATE"), ["20261102", "20261221", "20261228", "20270208", "20270329", "20270405", "20270517"]);
  assert.match(monday, /EXDATE;TZID=Europe\/Brussels:20261102T082500\r\n/);
  assert.match(monday, /RRULE:FREQ=WEEKLY;UNTIL=20270628T215959Z/);
  // Woensdag: ook 11 november valt weg.
  const [wednesday] = eventsOf(result.ics, "Wiskunde").filter((e) => e.includes("DTSTART;TZID=Europe/Brussels:20261021"));
  assert.ok(dates(wednesday, "EXDATE").includes("20261111"));
  assert.match(wednesday, /UNTIL=20270630T215959Z/);
  assert.ok(result.ics.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75));
});

test("agenda: een les begint niet op een vrije dag", () => {
  const s = school();
  s.grid.holidays = flemishHolidays(2026);
  const result = rosterIcs(s, roster, "klas", "1a", new Date(2026, 10, 3)); // in de herfstvakantie
  assert.ok(result.ok);
  const starts = dates(result.ics.replace(/\r\n /g, ""), "DTSTART;TZID=Europe/Brussels");
  assert.ok(starts.every((d) => d >= "20261109"), starts.join(","));
  // De woensdagles begint pas op 18 november: 11 november is Wapenstilstand.
  assert.ok(starts.includes("20261118") && !starts.includes("20261111"));
});

test("agenda: A-lessen volgen de telling van de school rond een vakantie", () => {
  const s = school();
  s.grid.holidays = flemishHolidays(2026);
  s.grid.a_week_start = "2026-10-19";
  const today = new Date(2026, 9, 20);

  // Kalenderweken: om de twee weken, de herfstvakantie (2/11, een A-week) valt gewoon weg.
  const plain = rosterIcs(s, roster, "klas", "1a", today);
  assert.ok(plain.ok);
  const [one] = eventsOf(plain.ics, "Aardrijkskunde");
  assert.equal(eventsOf(plain.ics, "Aardrijkskunde").length, 1);
  assert.match(one, /RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=/);
  assert.deepEqual(dates(one, "EXDATE").slice(0, 2), ["20261102", "20261228"]);

  // Vakantieweken tellen niet mee: na de herfstvakantie is 9/11 de A-week, een nieuw ritme.
  s.grid.ab_skip_holidays = true;
  const skipping = rosterIcs(s, roster, "klas", "1a", today);
  assert.ok(skipping.ok);
  const series = eventsOf(skipping.ics, "Aardrijkskunde");
  assert.deepEqual(series.slice(0, 2).map((e) => dates(e, "DTSTART;TZID=Europe/Brussels")[0]), ["20261019", "20261109"]);
  assert.ok(!series[0].includes("RRULE"), "één les vóór de herfstvakantie is een losse afspraak");
  assert.equal(new Set(series.map((e) => /UID:([^\r]+)/.exec(e)![1])).size, series.length);
  // 9/11 A, 23/11 A, 7/12 A, (kerst), 11/1 A: de kerstvakantie van twee weken breekt het ritme niet.
  assert.match(series[1], /RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=/);
  assert.deepEqual(dates(series[1], "EXDATE").slice(0, 1), ["20261221"]);
  assert.equal(skipping.events, plain.events);
});

// ── Inlezen en bewaren ──────────────────────────────────────────────────────

test("vrije dagen plakken uit Excel", () => {
  const rows = [
    ["Naam", "Van", "Tot en met"],
    ["Herfstvakantie", "02/11/2026", "08/11/2026"],
    ["Pedagogische studiedag", "14 oktober 2026", ""],
    ["", "2026-11-11", ""],
    ["Fout", "ergens in mei", ""],
    ["Omgekeerd", "8/11/2026", "2/11/2026"],
    ["Herfst nog eens", "2/11/2026", "8/11/2026"],
  ];
  const { mapping, hasHeader } = guessMapping(rows, "vrijedagen");
  assert.ok(hasHeader);
  const result = applyImport(school(), "vrijedagen", rows, mapping, hasHeader);
  assert.equal(result.added, 3);
  assert.deepEqual(holidaysOf(result.data.grid), [
    { name: "Pedagogische studiedag", start: "2026-10-14", end: "2026-10-14" },
    { name: "Herfstvakantie", start: "2026-11-02", end: "2026-11-08" },
    { name: "Vrije dag", start: "2026-11-11", end: "2026-11-11" },
  ]);
  assert.deepEqual(result.skipped.map((s) => [s.row, !!s.known]), [[5, false], [6, false], [7, true]]);
  assert.ok(parseSchoolData(result.data).ok);
});

test("vrije dagen gaan mee naar Excel en komen er ongeschonden uit terug", async () => {
  const s = school();
  s.grid.holidays = mergeHolidays([{ name: "Pedagogische studiedag", start: "2026-10-14", end: "2026-10-14" }], flemishHolidays(2026));
  const bytes = writeWorkbook(schoolSheets(s));
  const sheets = await readWorkbook(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const plan = planWorkbook(sheets);
  assert.equal(plan.unknown.length, 0);
  const blank = school();
  blank.lessons = [];
  const back = applyWorkbook(blank, plan);
  assert.deepEqual(holidaysOf(back.data.grid), holidaysOf(s.grid));
  // Nog eens inlezen in dezelfde school: alles stond er al.
  const again = applyWorkbook(back.data, plan).parts.find((p) => p.kind === "vrijedagen")!;
  assert.equal(again.result.added, 0);
  assert.ok(again.result.skipped.every((x) => x.known));
});

test("een tabblad met “van” en “tot” zonder datums is geen lijst vrije dagen", () => {
  const plan = planWorkbook([{ name: "Uren", rows: [["Van", "Tot"], ["8.25", "9.15"], ["9.15", "10.05"]] }]);
  assert.equal(plan.parts.length, 0);
  assert.equal(plan.unknown.length, 1);
});

test("ongeldige vrije dagen worden geweigerd", () => {
  const bad = (holiday: Holiday) => parseSchoolData({ ...school(), name: undefined, grid: { ...school().grid, holidays: [holiday] } });
  assert.ok(!bad({ name: "x", start: "2027-02-30", end: "2027-03-01" }).ok);
  assert.ok(!bad({ name: "x", start: "2027-03-02", end: "2027-03-01" }).ok);
  assert.ok(bad({ name: "", start: "2027-03-01", end: "2027-03-01" }).ok);
});

// ── Halve vrije dagen ───────────────────────────────────────────────────────

test("een halve vrije dag: alleen de voormiddag of de namiddag is vrij", () => {
  const contact: Holiday = { name: "Oudercontact", start: "2026-12-17", end: "2026-12-17", part: "namiddag" };
  const exams: Holiday = { name: "Proefwerken", start: "2026-12-07", end: "2026-12-11", part: "voormiddag" };
  assert.equal(describePeriod(contact), "op donderdag 17 december 2026 in de namiddag");
  assert.equal(describePeriod(exams), "van 7 tot en met 11 december 2026, telkens in de voormiddag");
  // Er is die dag nog les: het is geen vrije dag en een week vol halve dagen is geen vakantieweek.
  assert.equal(freeDay([contact], utc("2026-12-17")), undefined);
  assert.ok(!isHolidayWeek([exams], utc("2026-12-07")));
  assert.ok(freeAt([contact], utc("2026-12-17"), "namiddag"));
  assert.ok(!freeAt([contact], utc("2026-12-17"), "voormiddag"));
  assert.ok(!freeAt([contact], utc("2026-12-18"), "namiddag"));
  // Een hele vrije dag is in beide dagdelen vrij.
  assert.ok(freeAt(flemishHolidays(2026), utc("2026-11-11"), "voormiddag") && freeAt(flemishHolidays(2026), utc("2026-11-11"), "namiddag"));
  // Dezelfde dag in een ander dagdeel is een andere periode.
  const morning: Holiday = { ...contact, name: "Klassenraad", part: "voormiddag" };
  assert.equal(mergeHolidays([contact], [morning, contact]).length, 2);
});

test("voormiddag en namiddag: de grens ligt bij de middagpauze", () => {
  const periods = ["8.25", "9.15", "10.20", "11.10", "12.55", "13.45", "14.45", "15.35"];
  assert.equal(lastMorningPeriod({ periods, lunch_after: 3 }), 3);
  assert.equal(partOfPeriod({ periods, lunch_after: 3 }, 3), "voormiddag");
  assert.equal(partOfPeriod({ periods, lunch_after: 3 }, 4), "namiddag");
  // Een school met vijf lesuren voor de middag.
  assert.equal(partOfPeriod({ periods, lunch_after: 4 }, 4), "voormiddag");
  // Zonder middagpauze: de eerste helft van de dag.
  assert.equal(lastMorningPeriod({ periods }), 3);
  assert.equal(lastMorningPeriod({ periods: periods.slice(0, 7) }), 3);
});

test("een dagdeel zoals mensen het schrijven", () => {
  for (const text of ["namiddag", "Namiddag", "NM", "n.m.", "de namiddag", "middag"]) assert.equal(parseDayPart(text), "namiddag", text);
  for (const text of ["voormiddag", "VM", "v.m.", "ochtend"]) assert.equal(parseDayPart(text), "voormiddag", text);
  for (const text of ["", "  ", "hele dag", "de hele dag", "volledige dag"]) assert.equal(parseDayPart(text), null, text);
  assert.equal(parseDayPart("soms"), undefined);
});

test("agenda: op een halve vrije dag valt alleen dat dagdeel weg", () => {
  const s = school();
  // Dinsdag een blokuur wiskunde over de twee lesuren; in dit raster is het 2de lesuur de namiddag.
  s.lessons[0] = { ...s.lessons[0], hours: 4 };
  const block: Placement[] = [...roster, { lesson_id: "wis", day: 1, period: 0, room_id: "k1" }, { lesson_id: "wis", day: 1, period: 1, room_id: "k1" }];
  const tuesday = (ics: string) => eventsOf(ics, "Wiskunde").filter((e) => e.includes("DTSTART;TZID=Europe/Brussels:20261020"));
  // Zonder halve dagen is het blokuur één afspraak.
  const whole = rosterIcs(s, block, "klas", "1a", new Date(2026, 9, 20));
  assert.ok(whole.ok);
  assert.equal(tuesday(whole.ics).length, 1);
  // Met een vrije namiddag op dinsdag 17 november: twee afspraken, en alleen de tweede slaat die dag over.
  s.grid.holidays = [{ name: "Oudercontact", start: "2026-11-17", end: "2026-11-17", part: "namiddag" }];
  const half = rosterIcs(s, block, "klas", "1a", new Date(2026, 9, 20));
  assert.ok(half.ok);
  const [first, second] = tuesday(half.ics);
  assert.match(first, /DTSTART;TZID=Europe\/Brussels:20261020T082500/);
  assert.deepEqual(dates(first, "EXDATE"), []);
  assert.match(second, /DTSTART;TZID=Europe\/Brussels:20261020T091500/);
  assert.deepEqual(dates(second, "EXDATE"), ["20261117"]);
  // De maandagles in het 2de lesuur (alleen week A) merkt er niets van.
  assert.ok(eventsOf(half.ics, "Aardrijkskunde").every((e) => dates(e, "EXDATE").length === 0));
});

test("halve vrije dagen plakken, bewaren en via Excel heen en terug", async () => {
  const rows = [
    ["Naam", "Datum", "Dagdeel"],
    ["Oudercontact", "17/12/2026", "namiddag"],
    ["Klassenraad", "17/12/2026", "VM"],
    ["Sportdag", "18/12/2026", "hele dag"],
    ["", "21/05/2027", "nm"],
    ["Raar", "22/05/2027", "soms"],
    ["Oudercontact nog eens", "17/12/2026", "Namiddag"],
  ];
  const { mapping, hasHeader } = guessMapping(rows, "vrijedagen");
  assert.ok(hasHeader);
  assert.notEqual(mapping.deel, null);
  const result = applyImport(school(), "vrijedagen", rows, mapping, hasHeader);
  assert.equal(result.added, 4);
  assert.deepEqual(holidaysOf(result.data.grid), [
    { name: "Oudercontact", start: "2026-12-17", end: "2026-12-17", part: "namiddag" },
    { name: "Klassenraad", start: "2026-12-17", end: "2026-12-17", part: "voormiddag" },
    { name: "Sportdag", start: "2026-12-18", end: "2026-12-18" },
    { name: "Vrije namiddag", start: "2027-05-21", end: "2027-05-21", part: "namiddag" },
  ]);
  assert.deepEqual(result.skipped.map((x) => [x.row, !!x.known]), [[6, false], [7, true]]);
  assert.match(result.skipped[0].reason, /geen dagdeel/);
  const parsed = parseSchoolData(result.data);
  assert.ok(parsed.ok);

  const bytes = writeWorkbook(schoolSheets(result.data as SchoolData));
  const sheets = await readWorkbook(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const blank = school();
  blank.lessons = [];
  const back = applyWorkbook(blank, planWorkbook(sheets));
  assert.deepEqual(holidaysOf(back.data.grid), holidaysOf(result.data.grid));

  const bad = parseSchoolData({ ...school(), grid: { ...school().grid, holidays: [{ name: "x", start: "2027-03-01", end: "2027-03-01", part: "avond" }] } });
  assert.ok(!bad.ok);
});

// ── Vrij voor enkele klassen ────────────────────────────────────────────────

const classes = [
  { id: "1a", name: "1A", size: 20 },
  { id: "1b", name: "1B", size: 20 },
  { id: "2a", name: "2A", size: 20 },
];
const uitstap: Holiday = { name: "Uitstap", start: "2026-10-21", end: "2026-10-21", class_ids: ["1a", "1b"] };

test("vrij voor enkele klassen: alleen hun lessen vallen weg, de school blijft open", () => {
  const wed = utc("2026-10-21");
  assert.deepEqual(classesOf(uitstap), ["1a", "1b"]);
  assert.equal(classesOf({ class_ids: [] }), null);
  assert.equal(freeAt([uitstap], wed, "voormiddag"), false, "voor de school is het een gewone lesdag");
  assert.equal(freeDay([uitstap], wed), undefined);
  assert.equal(isHolidayWeek([{ ...uitstap, start: "2026-10-19", end: "2026-10-23" }], utc("2026-10-19")), false);
  assert.equal(freeFor([uitstap], wed, "voormiddag", ["1a"]), true);
  assert.equal(freeFor([uitstap], wed, "namiddag", ["1a", "1b"]), true);
  assert.equal(freeFor([uitstap], wed, "voormiddag", ["1a", "2a"]), false, "een les met 2A erbij gaat door");
  assert.equal(freeFor([uitstap, { ...uitstap, class_ids: ["2a"] }], wed, "voormiddag", ["1a", "2a"]), true);
  assert.equal(freeFor([{ ...uitstap, part: "namiddag" }], wed, "voormiddag", ["1a"]), false);
  assert.equal(freeFor([uitstap], utc("2026-10-22"), "voormiddag", ["1a"]), false);
  assert.equal(freeFor([{ name: "Studiedag", start: "2026-10-21", end: "2026-10-21" }], wed, "voormiddag", ["2a"]), true);
  assert.equal(upcomingHoliday([uitstap], utc("2026-10-20")), null, "de melding bovenaan is voor de hele school");
});

test("voor wie een vrije periode geldt, in gewone taal", () => {
  assert.equal(scopeLabel({}, classes), "de hele school");
  assert.equal(scopeLabel(uitstap, classes), "het 1ste jaar");
  assert.equal(scopeLabel({ class_ids: ["1a"] }, classes), "1A");
  assert.equal(scopeLabel({ class_ids: ["1a", "2a"] }, classes), "1A en 2A");
  assert.equal(scopeLabel({ class_ids: ["1a", "1b", "2a"] }, classes), "het 1ste jaar en 2A");
});

test("klassen voor een vrije periode lezen uit Excel", () => {
  assert.deepEqual(parseClassScope("", classes), { ok: true, ids: null });
  assert.deepEqual(parseClassScope("hele school", classes), { ok: true, ids: null });
  assert.deepEqual(parseClassScope("1A", classes), { ok: true, ids: ["1a"] });
  assert.deepEqual(parseClassScope("2a + 1b", classes), { ok: true, ids: ["1b", "2a"] });
  assert.deepEqual(parseClassScope("1ste jaar", classes), { ok: true, ids: ["1a", "1b"] });
  assert.deepEqual(parseClassScope("1e jaar en 2A", classes), { ok: true, ids: null }, "alle klassen samen is de hele school");
  assert.deepEqual(parseClassScope("jaar 2", classes), { ok: true, ids: ["2a"] });
  assert.deepEqual(parseClassScope("3C", classes), { ok: false, error: 'klas "3C" bestaat niet' });
  assert.deepEqual(parseClassScope("4de jaar", classes), { ok: false, error: "er is geen klas in het 4de jaar" });
});

test("vrije dagen met klassen: inlezen, controleren en een klas verwijderen", () => {
  const s = { ...school(), classes };
  const table = [["Naam", "Van", "Tot en met", "Klassen"], ["Uitstap", "21/10/2026", "", "1ste jaar"], ["Sportdag", "22/10/2026", "", "3C"]];
  const { mapping, hasHeader } = guessMapping(table, "vrijedagen");
  const result = applyImport(s, "vrijedagen", table, mapping, hasHeader);
  assert.equal(result.added, 1);
  assert.deepEqual(result.skipped.map((x) => x.reason), ['klas "3C" bestaat niet']);
  assert.deepEqual(result.data.grid.holidays, [{ name: "Uitstap", start: "2026-10-21", end: "2026-10-21", class_ids: ["1a", "1b"] }]);
  assert.ok(parseSchoolData(result.data).ok);
  const wrong = { ...result.data, grid: { ...result.data.grid, holidays: [{ ...uitstap, class_ids: ["zz"] }] } };
  const parsed = parseSchoolData(wrong);
  assert.ok(!parsed.ok && /verwijst naar een klas die niet bestaat/.test(parsed.error));
  // Een klas verwijderen: ze verdwijnt uit de periode; zonder klassen meer valt de periode weg (ze mag niet voor iedereen gaan gelden).
  const without1a = removeClass(result.data, "1a");
  assert.deepEqual(without1a.grid.holidays?.[0].class_ids, ["1b"]);
  assert.deepEqual(removeClass(without1a, "1b").grid.holidays, []);
  assert.deepEqual(clearSchoolData(result.data).grid.holidays, []);
  const plain = { ...s, grid: { ...s.grid, holidays: flemishHolidays(2026) } };
  assert.equal(removeClass(plain, "1a").grid, plain.grid, "zonder vrije dagen voor klassen verandert de dagindeling niet");
});

test("de werkmap bewaart voor welke klassen een vrije dag geldt", async () => {
  const s = { ...school(), classes, grid: { ...school().grid, holidays: [uitstap, { name: "Studiedag", start: "2026-11-25", end: "2026-11-25" }] } };
  const sheet = schoolSheets(s).find((x) => x.name === "Vrije dagen")!;
  assert.deepEqual(sheet.rows[1].slice(3), ["", "1A, 1B", ""]);
  assert.deepEqual(sheet.rows[2].slice(3), ["", "", ""]);
});

test("agenda en vervangingen: een les van een klas op uitstap valt weg", () => {
  const s = { ...school(), grid: { ...school().grid, holidays: [{ ...uitstap, class_ids: ["1a"] }] } };
  const result = rosterIcs(s, roster, "klas", "1a", new Date(2026, 9, 19)); // maandag 19 oktober 2026
  assert.ok(result.ok);
  // De woensdagles van 21 oktober valt weg: de reeks begint pas een week later.
  const wednesdays = eventsOf(result.ics, "Wiskunde").flatMap((e) => dates(e, "DTSTART;TZID=Europe/Brussels")).filter((d) => d >= "20261021" && d <= "20261028");
  assert.deepEqual(wednesdays, ["20261028"]);
  assert.equal(lessonsOn(s, roster, "2026-10-21").length, 0, "die dag geen les voor 1A");
  assert.equal(affectedLessons(s, roster, "2026-10-21", [{ teacherId: "an", part: null, note: "" }]).length, 0);
  assert.equal(nextSchoolDay(s, "2026-10-20"), "2026-10-21", "voor de school blijft het een lesdag");
});

// ── Elke week op een vaste dag (stage op donderdag, zwemmen op dinsdag) ───────

const stage: Holiday = { name: "Stage", start: "2027-01-11", end: "2027-03-26", class_ids: ["1b"], weekdays: [3] };

test("een vrije periode op een vaste weekdag geldt alleen op die dag", () => {
  assert.deepEqual(weekdaysOf(stage), [3]);
  assert.equal(weekdaysOf({ weekdays: [] }), null, "een lege lijst is elke dag");
  assert.equal(weekdaysOf({}), null);
  const thursday = utc("2027-01-14");
  const wednesday = utc("2027-01-13");
  assert.equal(freeFor([stage], thursday, "voormiddag", ["1b"]), true);
  assert.equal(freeFor([stage], thursday, "namiddag", ["1b"]), true);
  assert.equal(freeFor([stage], wednesday, "voormiddag", ["1b"]), false, "op woensdag is 1B gewoon op school");
  assert.equal(freeFor([stage], utc("2027-04-01"), "voormiddag", ["1b"]), false, "na de periode niet meer");
  assert.equal(freeFor([stage], thursday, "voormiddag", ["1a", "1b"]), false, "een les met 1A en 1B gaat door");
  const school: Holiday = { name: "Vrije woensdag", start: "2027-01-11", end: "2027-01-31", weekdays: [2] };
  assert.equal(freeAt([school], wednesday, "voormiddag"), true);
  assert.equal(freeAt([school], thursday, "voormiddag"), false);
  assert.equal(freeDay([school], wednesday)?.name, "Vrije woensdag");
  assert.equal(freeDay([school], thursday), undefined);
  assert.equal(isHolidayWeek([school], utc("2027-01-11")), false, "een week met maar één vrije dag is geen vakantieweek");
  assert.notEqual(upcomingHoliday([school], thursday)?.now, true, "op donderdag is de vrije woensdag niet bezig");
});

test("vaste weekdagen in gewone taal", () => {
  assert.equal(weekdaysLabel([3]), "op donderdag");
  assert.equal(weekdaysLabel([3, 0]), "op maandag en donderdag");
  assert.equal(weekdaysLabel([0, 1, 4]), "op maandag, dinsdag en vrijdag");
  assert.equal(describePeriod(stage), "van 11 januari tot en met 26 maart 2027, telkens op donderdag");
  assert.equal(describePeriod({ ...stage, part: "namiddag" }), "van 11 januari tot en met 26 maart 2027, telkens op donderdag in de namiddag");
  assert.equal(describePeriod({ ...stage, end: stage.start }), "op maandag 11 januari 2027", "één dag: de weekdag doet er niet toe");
  assert.equal(freeFor([{ ...stage, end: stage.start }], utc("2027-01-11"), "voormiddag", ["1b"]), true, "ook al is die dag geen donderdag");
});

test("vaste weekdagen lezen uit Excel", () => {
  const days = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"];
  assert.deepEqual(parseWeekdays("donderdag", days), [3]);
  assert.deepEqual(parseWeekdays("elke donderdag", days), [3]);
  assert.deepEqual(parseWeekdays("ma, do", days), [0, 3]);
  assert.deepEqual(parseWeekdays("donderdag en maandag", days), [0, 3]);
  assert.equal(parseWeekdays("", days), null);
  assert.equal(parseWeekdays("elke dag", days), null);
  assert.equal(parseWeekdays("zaterdag", days), undefined, "geen lesdag");
});

test("de werkmap bewaart de vaste weekdag van een vrije periode", async () => {
  const s = { ...school(), classes, grid: { ...school().grid, holidays: [stage] } };
  const sheet = schoolSheets(s).find((x) => x.name === "Vrije dagen")!;
  assert.deepEqual(sheet.rows[0].at(-1), { value: "Elke week op", style: "kop" });
  assert.deepEqual(sheet.rows[1].at(-1), "donderdag");
  const bytes = writeWorkbook(schoolSheets(s));
  const sheets = await readWorkbook(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const back = applyWorkbook({ ...s, grid: { ...s.grid, holidays: [] } }, planWorkbook(sheets));
  assert.deepEqual(back.data.grid.holidays?.map((h) => [h.name, h.weekdays]), [["Stage", [3]]]);
});
