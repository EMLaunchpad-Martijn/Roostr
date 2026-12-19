// Een weekrooster als agendabestand (.ics) voor Outlook, Google Agenda of Apple Agenda.
import type { SchoolData } from "./school-schema";
import type { Lesson, Placement } from "./types";
import { usesCampuses } from "./campuses";
import { addDays, freeFor, hasHalfDays, holidaysOf, lastMorningPeriod, parseIsoDate, partOfPeriod } from "./holidays";
import { mondayOf, weekOfMonday, type Week } from "./weeks";
import { breakName, END_OF_DAY, lastOpenPeriod, type DutyPlan } from "./duties";
import type { CarePlan } from "./care";
import { councilMembers, teacherCouncils, type CouncilPlan } from "./councils";
import { teacherSchedule, type ParentEvening } from "./parent-evening";
import type { YearAgendaItem, YearEvent } from "./year-calendar";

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
const ymdIso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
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

/** Een wekelijkse afspraak buiten de lessen: een toezicht of een uur begeleiding. */
export type WeeklyEvent = {
  uid: string;
  day: number;
  // Het lesuur waarbij de afspraak hoort (na een pauze: het lesuur erna), voor halve vrije dagen.
  period: number;
  start: number;
  end: number;
  summary: string;
  location?: string;
  description?: string;
  // Valt weg als deze klassen allemaal vrij zijn (uitstap); leeg = alleen vakanties van de hele school.
  classIds?: string[];
  // Alleen tussen deze datums (JJJJ-MM-DD), bv. een begeleiding die maar een tijd loopt.
  from?: string;
  until?: string;
};

/**
 * Wekelijkse afspraken van deze week tot 30 juni, zonder vakanties en vrije dagen. Elke week,
 * ook met A- en B-weken: toezichten en begeleiding wisselen niet mee.
 */
export function weeklyIcs(school: SchoolData, calendarName: string, events: WeeklyEvent[], today: Date = new Date()): CalendarResult {
  const holidays = holidaysOf(school.grid);
  const end = schoolYearEnd(today);
  const mondays: Date[] = [];
  for (let monday = mondayOf(today); monday.getTime() <= end.getTime(); monday = addDays(monday, 7)) mondays.push(monday);
  const stamp = `${ymd(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())))}T000000Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Roostr//Lesrooster//NL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${text(calendarName)}`,
    "X-WR-TIMEZONE:Europe/Brussels",
    ...timezone,
  ];
  let count = 0;
  const sorted = [...events].sort((a, b) => a.day - b.day || a.start - b.start);
  for (const e of sorted) {
    const part = partOfPeriod(school.grid, e.period);
    // Zonder klassen telt alleen een vrije dag van de hele school.
    const dates = mondays
      .map((m) => addDays(m, e.day))
      .filter((date) => date.getTime() <= end.getTime() && !freeFor(holidays, date, part, e.classIds ?? []))
      .filter((date) => (!e.from || ymdIso(date) >= e.from) && (!e.until || ymdIso(date) <= e.until));
    if (dates.length === 0) continue;
    count++;
    toSeries(dates, 7).forEach((series, index) => {
      const first = series.dates[0];
      const last = series.dates.at(-1)!;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${e.uid}${index ? `-${index + 1}` : ""}@roostr`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Europe/Brussels:${ymd(first)}T${hm(e.start)}`,
        `DTEND;TZID=Europe/Brussels:${ymd(first)}T${hm(e.end)}`,
      );
      if (series.dates.length > 1) lines.push(`RRULE:FREQ=WEEKLY;UNTIL=${ymd(last)}T215959Z`);
      for (const skipped of series.skipped) lines.push(`EXDATE;TZID=Europe/Brussels:${ymd(skipped)}T${hm(e.start)}`);
      lines.push(`SUMMARY:${text(e.summary)}`);
      if (e.location) lines.push(`LOCATION:${text(e.location)}`);
      if (e.description) lines.push(`DESCRIPTION:${text(e.description)}`);
      lines.push("END:VEVENT");
    });
  }
  lines.push("END:VCALENDAR");
  return { ok: true, ics: lines.map(fold).join("\r\n") + "\r\n", events: count };
}

const NO_TIMES = "Voor de agenda heeft elk lesuur een beginuur nodig, bv. 8.25. Vul dat in bij Gegevens, Dagindeling.";
// Toezicht voor de eerste les begint zoveel minuten voor het eerste lesuur.
const BEFORE_FIRST = 15;

/** De toezichten van één leerkracht als agenda: elke week, tijdens de pauze. */
export function dutyIcs(school: SchoolData, plan: DutyPlan, teacherId: string, today: Date = new Date()): CalendarResult {
  const times = periodTimes(school.grid.periods);
  const name = school.teachers.find((t) => t.id === teacherId)?.name ?? "";
  const events: WeeklyEvent[] = [];
  for (const a of plan.assignments) {
    if (!a.teacherIds.includes(teacherId)) continue;
    const post = plan.posts.find((p) => p.id === a.postId)?.name ?? "";
    // Na de laatste les: een blok van een kwartier na het laatste lesuur van die dag.
    const last = a.after === END_OF_DAY ? times[lastOpenPeriod(school.grid, a.day)] : null;
    if (a.after === END_OF_DAY && !last) return { ok: false, error: NO_TIMES };
    const next = last ? null : times[a.after + 1];
    if (!last && !next) return { ok: false, error: NO_TIMES };
    const before = !last && a.after >= 0 ? times[a.after] : null;
    if (!last && a.after >= 0 && !before) return { ok: false, error: NO_TIMES };
    const start = last ? last.end : before ? before.end : next!.start - BEFORE_FIRST;
    // Volgen twee lesuren elkaar zonder pauze op, dan toch een kort blok.
    const end = last ? start + BEFORE_FIRST : Math.max(next!.start, start + 10);
    events.push({
      uid: `toezicht-${a.postId}-${a.day}-${a.after}-${teacherId}`,
      day: a.day,
      period: a.after === END_OF_DAY ? lastOpenPeriod(school.grid, a.day) : a.after + 1,
      start,
      end,
      summary: `Toezicht ${post}`,
      location: post,
      description: breakName(school.grid, a.after),
    });
  }
  return weeklyIcs(school, `Toezichten ${name}`.trim(), events, today);
}

/** De begeleidingen van één begeleider als agenda: elke week, tijdens het lesuur. */
export function careIcs(school: SchoolData, plan: CarePlan, staffId: string, today: Date = new Date()): CalendarResult {
  const times = periodTimes(school.grid.periods);
  const name = school.teachers.find((t) => t.id === staffId)?.name ?? "";
  const classes = new Map(school.classes.map((c) => [c.id, c.name]));
  const events: WeeklyEvent[] = [];
  for (const slot of plan.slots) {
    const item = plan.items.find((i) => i.id === slot.itemId);
    if (!item || item.staffId !== staffId) continue;
    const time = times[slot.period];
    if (!time) return { ok: false, error: NO_TIMES };
    events.push({
      uid: `begeleiding-${item.id}-${slot.day}-${slot.period}`,
      day: slot.day,
      period: slot.period,
      start: time.start,
      end: time.end,
      summary: `Begeleiding ${item.label}${item.inClass ? " in de klas" : ""} (${item.classIds.map((c) => classes.get(c) ?? "").join(", ")})`,
      location: item.roomId && !item.inClass ? school.rooms.find((r) => r.id === item.roomId)?.name : undefined,
      classIds: item.classIds,
      ...(item.from ? { from: item.from } : {}),
      ...(item.until ? { until: item.until } : {}),
    });
  }
  return weeklyIcs(school, `Begeleiding ${name}`.trim(), events, today);
}

/** Een afspraak op één datum, met begin- en einduur als "17:30". */
/** Een losse afspraak. Zonder begin- en einduur duurt ze de hele dag, met `until` meerdere dagen (tot en met). */
export type OneOffEvent = { uid: string; date: string; start: string; end: string; until?: string; summary: string; location?: string; description?: string };

const hhmm = (time: string) => `${time.replace(":", "")}00`;

/** Losse afspraken (klassenraden, een oudercontact) als agendabestand. */
export function oneOffIcs(calendarName: string, events: OneOffEvent[], today: Date = new Date()): CalendarResult {
  const stamp = `${ymd(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())))}T000000Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Roostr//Lesrooster//NL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${text(calendarName)}`,
    "X-WR-TIMEZONE:Europe/Brussels",
    ...timezone,
  ];
  const sorted = [...events].filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date)).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  for (const e of sorted) {
    const day = e.date.replaceAll("-", "");
    lines.push("BEGIN:VEVENT", `UID:${e.uid}@roostr`, `DTSTAMP:${stamp}`);
    if (e.start && e.end) lines.push(`DTSTART;TZID=Europe/Brussels:${day}T${hhmm(e.start)}`, `DTEND;TZID=Europe/Brussels:${day}T${hhmm(e.end)}`);
    else {
      // Een hele dag: het einde is de dag na de laatste dag (zo wil de norm het).
      const last = parseIsoDate(e.until && e.until >= e.date ? e.until : e.date)!;
      lines.push(`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${ymd(addDays(last, 1))}`);
    }
    lines.push(`SUMMARY:${text(e.summary)}`);
    if (e.location) lines.push(`LOCATION:${text(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${text(e.description)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return { ok: true, ics: lines.map(fold).join("\r\n") + "\r\n", events: sorted.length };
}

/** De klassenraden van een leerkracht: elke klassenraad een afspraak, met wie er nog bij is. */
export function councilIcs(school: SchoolData, plan: CouncilPlan, teacherId: string, today: Date = new Date()): CalendarResult {
  const name = school.teachers.find((t) => t.id === teacherId)?.name ?? "";
  const classes = new Map(school.classes.map((c) => [c.id, c.name]));
  const teachers = new Map(school.teachers.map((t) => [t.id, t.name]));
  const events = teacherCouncils(school, plan, teacherId).flatMap((day) =>
    day.councils.map((c) => ({
      uid: `klassenraad-${day.session.id}-${c.classId}`,
      date: day.session.date,
      start: c.start,
      end: c.end,
      summary: `Klassenraad ${classes.get(c.classId) ?? ""}`,
      description: `Met ${councilMembers(school, c.classId).filter((t) => t !== teacherId).map((t) => teachers.get(t)).join(", ")}.`,
    })),
  );
  return oneOffIcs(`${plan.name || "Klassenraden"} ${name}`.trim(), events, today);
}

/** Het oudercontact van een leerkracht: één afspraak van het eerste tot het laatste gesprek, met de lijst erbij. */
export function parentEveningIcs(school: SchoolData, e: ParentEvening, teacherId: string, today: Date = new Date()): CalendarResult {
  const name = school.teachers.find((t) => t.id === teacherId)?.name ?? "";
  const classes = new Map(school.classes.map((c) => [c.id, c.name]));
  const families = new Map(e.families.map((f) => [f.id, f]));
  const talks = teacherSchedule(e, teacherId);
  const room = school.teachers.find((t) => t.id === teacherId)?.home_room_id;
  const events: OneOffEvent[] =
    talks.length === 0 || !e.date
      ? []
      : [
          {
            uid: `oudercontact-${e.date}-${teacherId}`,
            date: e.date,
            start: talks[0].start,
            end: talks.at(-1)!.end,
            summary: e.name || "Oudercontact",
            location: room ? (school.rooms.find((r) => r.id === room)?.name ?? undefined) : undefined,
            description: talks
              .map((t) => {
                const f = families.get(t.familyId);
                return `${t.start.replace(":", ".")} ${f?.label ?? ""}${f?.classId ? ` (${classes.get(f.classId) ?? ""})` : ""}`;
              })
              .join("\n"),
          },
        ];
  return oneOffIcs(`${e.name || "Oudercontact"} ${name}`.trim(), events, today);
}

/** De jaarkalender als agendabestand: vakanties als hele dagen (één afspraak per periode), de rest op zijn uur. */
export function yearIcs(calendarName: string, agenda: YearAgendaItem[], events: YearEvent[], today: Date = new Date()): CalendarResult {
  const out: OneOffEvent[] = [];
  for (const item of agenda) {
    if (item.kind === "vrij" || item.kind === "activiteit") out.push({ uid: `jaar-${item.key}-${item.from}`, date: item.from, until: item.until, start: "", end: "", summary: item.title, description: item.detail });
  }
  for (const e of events) {
    if (e.kind === "vrij" || e.kind === "activiteit") continue;
    out.push({ uid: `jaar-${e.key}`, date: e.date, start: e.start ?? "", end: e.end ?? "", summary: e.title, description: e.detail });
  }
  return oneOffIcs(calendarName, out, today);
}
