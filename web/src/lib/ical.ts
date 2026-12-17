// Een weekrooster als agendabestand (.ics) voor Outlook, Google Agenda of Apple Agenda.
import type { SchoolData } from "./school-schema";
import type { Lesson, Placement } from "./types";
import { usesCampuses } from "./campuses";
import { addDays, freeFor, hasHalfDays, holidaysOf, lastMorningPeriod, partOfPeriod } from "./holidays";
import { mondayOf, weekOfMonday, type Week } from "./weeks";

export type CalendarView = "klas" | "leerkracht" | "lokaal";

// Zonder een volgend lesuur om naar te kijken, duurt een les zo lang.
const DEFAULT_MINUTES = 50;

/** "8.25", "08:25" of "8u25" -> minuten sinds middernacht. Geen tijd = null. */
export function parseTime(label: string): number | null {
  const m = /^\s*(\d{1,2})\s*[.:uh]\s*(\d{2})?\s*$/i.exec(label);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2] ?? 0);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

/** Begin en einde (in minuten) van elk lesuur. Een les loopt tot het volgende lesuur als dat vlak erna begint. */
export function periodTimes(periods: string[]): ({ start: number; end: number } | null)[] {
  const starts = periods.map(parseTime);
  return starts.map((start, i) => {
    if (start === null) return null;
    const next = starts[i + 1];
    const follows = next != null && next > start && next - start <= DEFAULT_MINUTES + 10;
    return { start, end: follows ? next : start + DEFAULT_MINUTES };
  });
}

const pad = (n: number) => String(n).padStart(2, "0");
const text = (value: string) => value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Regels van meer dan 75 bytes worden volgens de iCalendar-norm afgebroken. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const n = new TextEncoder().encode(char).length;
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += n;
  }
  out.push(current);
  return out.join("\r\n ");
}

/** 30 juni van het lopende schooljaar. */
export function schoolYearEnd(today: Date): Date {
  const year = today.getMonth() >= 6 ? today.getFullYear() + 1 : today.getFullYear();
  return new Date(Date.UTC(year, 5, 30));
}

const ymd = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
const hm = (minutes: number) => `${pad(Math.floor(minutes / 60))}${pad(minutes % 60)}00`;

const timezone = [
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Brussels",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0200",
  "TZNAME:CEST",
  "DTSTART:19700329T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0200",
  "TZOFFSETTO:+0100",
  "TZNAME:CET",
  "DTSTART:19701025T030000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

export type CalendarResult = { ok: true; ics: string; events: number } | { ok: false; error: string };

const DAY = 24 * 60 * 60 * 1000;

/**
 * Zet een lijst lesdagen om in zo weinig mogelijk herhaalde afspraken: een reeks om de `step`
 * dagen met de overgeslagen dagen (vakantie) als uitzondering. Past een dag niet in het ritme
 * (de A/B-afwisseling verschoof na een vakantieweek), dan begint daar een nieuwe reeks.
 */
export function toSeries(dates: Date[], step: number): { dates: Date[]; skipped: Date[] }[] {
  const series: { dates: Date[]; skipped: Date[] }[] = [];
  for (const date of dates) {
    const current = series.at(-1);
    const days = current ? Math.round((date.getTime() - current.dates[0].getTime()) / DAY) : -1;
    if (!current || days % step !== 0) {
      series.push({ dates: [date], skipped: [] });
      continue;
    }
    for (let d = current.dates.at(-1)!.getTime() + step * DAY; d < date.getTime(); d += step * DAY) current.skipped.push(new Date(d));
    current.dates.push(date);
  }
  return series;
}

/**
 * Het rooster van één klas, leerkracht of lokaal als wekelijks herhaalde afspraken,
 * van deze week tot 30 juni. Lesuren van dezelfde les die op elkaar volgen in
 * hetzelfde lokaal (een blokuur) worden één afspraak. Een les van week A of week B
 * komt alleen in de weken van die soort. Vakanties en vrije dagen van de school
 * (dagindeling) worden overgeslagen.
 */
export function rosterIcs(
  school: SchoolData & { name?: string },
  placements: Placement[],
  view: CalendarView,
  entityId: string,
  today: Date = new Date(),
): CalendarResult {
  const times = periodTimes(school.grid.periods);
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const teachers = new Map(school.teachers.map((t) => [t.id, t.name]));
  const classes = new Map(school.classes.map((c) => [c.id, c.name]));
  const rooms = new Map(school.rooms.map((r) => [r.id, r.name]));
  // Met meer dan één campus staat de campus bij de plaats van de les.
  const campusOf = new Map(usesCampuses(school) ? school.rooms.filter((r) => r.campus).map((r) => [r.id, r.campus!]) : []);

  const mine = placements
    .filter((p) => {
      const lesson = lessons.get(p.lesson_id);
      if (!lesson) return false;
      if (view === "klas") return lesson.class_ids.includes(entityId);
      if (view === "leerkracht") return lesson.teacher_ids.includes(entityId);
      return p.room_id === entityId;
    })
    .sort((a, b) => a.lesson_id.localeCompare(b.lesson_id) || a.room_id.localeCompare(b.room_id) || a.day - b.day || a.period - b.period);
  if (mine.some((p) => !times[p.period])) {
    return { ok: false, error: "Voor de agenda heeft elk lesuur een beginuur nodig, bv. 8.25. Vul dat in bij Gegevens, Dagindeling." };
  }

  const holidays = holidaysOf(school.grid);
  // Met halve vrije dagen loopt een afspraak niet over de grens tussen voormiddag en namiddag.
  const halfDayEnd = hasHalfDays(holidays) ? lastMorningPeriod(school.grid) : -1;
  // Opeenvolgende lesuren van dezelfde les in hetzelfde lokaal samenvoegen.
  const blocks: { lesson: Lesson; room: string; day: number; first: number; last: number }[] = [];
  for (const p of mine) {
    const prev = blocks.at(-1);
    const joins =
      prev &&
      prev.lesson.id === p.lesson_id &&
      prev.room === p.room_id &&
      prev.day === p.day &&
      prev.last + 1 === p.period &&
      prev.last !== school.grid.lunch_after &&
      prev.last !== halfDayEnd;
    if (joins) prev.last = p.period;
    else blocks.push({ lesson: lessons.get(p.lesson_id)!, room: p.room_id, day: p.day, first: p.period, last: p.period });
  }
  blocks.sort((a, b) => a.day - b.day || a.first - b.first);

  const end = schoolYearEnd(today);
  // Elke week van nu tot het einde van het schooljaar, met de week (A of B) erbij.
  const calendarWeeks: { monday: Date; week: Week }[] = [];
  for (let monday = mondayOf(today); monday.getTime() <= end.getTime(); monday = addDays(monday, 7)) {
    calendarWeeks.push({ monday, week: weekOfMonday(school.grid, monday, today) });
  }
  const stamp = `${ymd(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())))}T000000Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Roostr//Lesrooster//NL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${text(`Lesrooster ${(view === "klas" ? classes : view === "leerkracht" ? teachers : rooms).get(entityId) ?? ""}`.trim())}`,
    "X-WR-TIMEZONE:Europe/Brussels",
    ...timezone,
  ];
  let events = 0;
  for (const b of blocks) {
    const week = b.lesson.week;
    const dates = calendarWeeks
      .filter((w) => !week || w.week === week)
      .map((w) => addDays(w.monday, b.day))
      .filter((date) => date.getTime() <= end.getTime() && !freeFor(holidays, date, partOfPeriod(school.grid, b.first), b.lesson.class_ids));
    if (dates.length === 0) continue;
    events++;
    const classNames = b.lesson.class_ids.map((id) => classes.get(id) ?? id).join(" + ");
    const teacherNames = b.lesson.teacher_ids.map((id) => teachers.get(id) ?? id).join(", ");
    const summary = view === "klas" ? b.lesson.subject : `${b.lesson.subject} ${classNames}`;
    toSeries(dates, week ? 14 : 7).forEach((series, index) => {
      const first = series.dates[0];
      const last = series.dates.at(-1)!;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${b.lesson.id}-${b.day}-${b.first}-${view}-${entityId}${index ? `-${index + 1}` : ""}@roostr`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Europe/Brussels:${ymd(first)}T${hm(times[b.first]!.start)}`,
        `DTEND;TZID=Europe/Brussels:${ymd(first)}T${hm(times[b.last]!.end)}`,
      );
      // 21.59 uur UTC is 's avonds laat in België, zomer en winter: de laatste les telt nog mee.
      if (series.dates.length > 1) lines.push(`RRULE:FREQ=WEEKLY;${week ? "INTERVAL=2;" : ""}UNTIL=${ymd(last)}T215959Z`);
      for (const skipped of series.skipped) lines.push(`EXDATE;TZID=Europe/Brussels:${ymd(skipped)}T${hm(times[b.first]!.start)}`);
      lines.push(
        `SUMMARY:${text(summary)}`,
        `LOCATION:${text(`${rooms.get(b.room) ?? ""}${campusOf.get(b.room) ? `, campus ${campusOf.get(b.room)}` : ""}`)}`,
        `DESCRIPTION:${text(`${teacherNames}\nKlas ${classNames}${week ? `\nWeek ${week}` : ""}`)}`,
        "END:VEVENT",
      );
    });
  }
  lines.push("END:VCALENDAR");
  return { ok: true, ics: lines.map(fold).join("\r\n") + "\r\n", events };
}
