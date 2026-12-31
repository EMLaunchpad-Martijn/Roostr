// De jaarkalender: alles wat in een schooljaar op vaste dagen valt, op één plaats. Vakanties en vrije
// dagen, klassenraden, het oudercontact en de examens, per dag voor een maandoverzicht en als lijst.
// Voor een leerkracht staat erbij wat haar of hem aangaat (eigen klassenraden, gesprekken, examens, toezichten).
import { sortedActivities, teacherActivities, type ActivityPlan } from "./activities";
import { clock, sortedSessions, teacherCouncils, type CouncilPlan } from "./councils";
import { examSeats, sortedMoments, teacherExamDuties, teacherExams, type ExamPlan } from "./exams";
import { addDays, holidaysOf, isoDate, onWeekday, parseIsoDate, partOf, scopeLabel, weekdaysLabel, weekdaysOf } from "./holidays";
import { teacherSchedule, type ParentEvening } from "./parent-evening";
import type { SchoolData } from "./school-schema";
import type { Holiday } from "./types";

export type YearEventKind = "vrij" | "activiteit" | "klassenraad" | "oudercontact" | "examen";

/** Iets op één dag van de kalender. */
export type YearEvent = {
  key: string;
  date: string;
  kind: YearEventKind;
  title: string;
  detail: string;
  // Gaat het de leerkracht aan (eigen klassenraad, gesprekken, examen of toezicht)?
  mine: boolean;
  // Hele school vrij (geen les) of alleen voor enkele klassen of een halve dag.
  wholeDay?: boolean;
  start?: string;
  end?: string;
};

/** Een regel in de lijst: een vakantie als periode, de rest per dag. */
export type YearAgendaItem = { key: string; from: string; until: string; kind: YearEventKind; title: string; detail: string; mine: boolean };

export type YearInput = { councils?: CouncilPlan | null; evening?: ParentEvening | null; exams?: ExamPlan | null; activities?: ActivityPlan | null };

/** Een schooljaar loopt van 1 september tot en met 30 juni. */
export const schoolYearRange = (startYear: number) => ({ from: `${startYear}-09-01`, until: `${startYear + 1}-06-30` });

/** "2026-2027" */
export const schoolYearLabel = (startYear: number) => `${startYear}-${startYear + 1}`;

/** De maanden van een schooljaar: september tot en met juni. */
export function schoolYearMonths(startYear: number): { year: number; month: number }[] {
  return Array.from({ length: 10 }, (_, i) => ({ year: i < 4 ? startYear : startYear + 1, month: (8 + i) % 12 }));
}

const weekday = (d: Date) => (d.getUTCDay() + 6) % 7;

/** De lesdagen (volgens de dagindeling) tussen twee datums, beide inbegrepen. */
function schoolDays(data: Pick<SchoolData, "grid">, from: string, until: string): string[] {
  const start = parseIsoDate(from);
  const end = parseIsoDate(until);
  if (!start || !end) return [];
  const out: string[] = [];
  for (let d = start; d.getTime() <= end.getTime(); d = addDays(d, 1)) if (weekday(d) < data.grid.days.length) out.push(isoDate(d));
  return out;
}

function holidayDetail(h: Holiday, classes: { id: string; name: string }[]): string {
  const part = partOf(h);
  const scope = scopeLabel(h, classes);
  return [part ? `${part} vrij` : "vrij", scope === "de hele school" ? "" : `voor ${scope}`].filter(Boolean).join(" ");
}

/** Alles van een schooljaar per dag, gesorteerd. Met `teacherId` staat `mine` aan bij wat die leerkracht aangaat. */
export function yearEvents(data: SchoolData, input: YearInput, startYear: number, teacherId: string | null = null): YearEvent[] {
  const { from, until } = schoolYearRange(startYear);
  const inYear = (date: string) => date >= from && date <= until;
  const className = new Map(data.classes.map((c) => [c.id, c.name]));
  const names = (ids: string[]) => ids.map((c) => className.get(c) ?? "?").join(", ");
  const events: YearEvent[] = [];

  holidaysOf(data.grid).forEach((h, i) => {
    const days = schoolDays(data, h.start < from ? from : h.start, h.end > until ? until : h.end).filter((day) => onWeekday(h, day));
    const wholeDay = !partOf(h) && !(h.class_ids && h.class_ids.length > 0);
    for (const date of days) events.push({ key: `vrij:${i}:${date}`, date, kind: "vrij", title: h.name, detail: holidayDetail(h, data.classes), mine: false, wholeDay });
  });

  if (input.councils) {
    const mineAt = new Map(teacherId ? teacherCouncils(data, input.councils, teacherId).map((d) => [d.session.id, d]) : []);
    for (const s of sortedSessions(input.councils)) {
      if (!inYear(s.date) || !input.councils.slots.some((x) => x.sessionId === s.id)) continue;
      const mine = mineAt.get(s.id);
      const own = mine ? `; jouw klassen: ${names(mine.councils.map((c) => c.classId))}` : "";
      events.push({
        key: `klassenraad:${s.id}`,
        date: s.date,
        kind: "klassenraad",
        title: input.councils.name || "Klassenraden",
        detail: `${clock(s.start)} tot ${clock(s.end)} uur${own}`,
        mine: !!mine,
        start: s.start,
        end: s.end,
      });
    }
  }

  const evening = input.evening;
  if (evening && evening.date && inYear(evening.date) && evening.meetings.length > 0) {
    const talks = teacherId ? teacherSchedule(evening, teacherId) : [];
    events.push({
      key: "oudercontact",
      date: evening.date,
      kind: "oudercontact",
      title: evening.name || "Oudercontact",
      detail: `${clock(evening.start)} tot ${clock(evening.end)} uur${talks.length ? `; ${talks.length === 1 ? "1 gesprek" : `${talks.length} gesprekken`} voor jou` : ""}`,
      mine: talks.length > 0,
      start: evening.start,
      end: evening.end,
    });
  }

  const exams = input.exams;
  if (exams && exams.slots.length > 0) {
    const ownExams = teacherId ? teacherExams(data, exams, teacherId) : [];
    const ownDuties = teacherId ? teacherExamDuties(exams, teacherId) : [];
    const seats = examSeats(exams);
    const dates = [...new Set(sortedMoments(exams).map((m) => m.date))].filter(inYear);
    for (const date of dates) {
      const moments = exams.moments.filter((m) => m.date === date);
      const ids = new Set(moments.map((m) => m.id));
      const classes = [...new Set(seats.filter((x) => ids.has(x.momentId)).map((x) => x.classId))];
      if (classes.length === 0) continue;
      const own = [
        ...ownExams.filter((x) => x.moment.date === date).map((x) => `jouw examen ${x.exam.subject} ${names(x.exam.classIds)}`),
        ...ownDuties.filter((x) => x.moment.date === date).map((x) => `toezicht ${names([x.classId])}`),
      ];
      events.push({
        key: `examen:${date}`,
        date,
        kind: "examen",
        title: exams.name || "Examens",
        detail: `${classes.length === data.classes.length ? "alle klassen" : names(classes.sort((a, b) => (className.get(a) ?? "").localeCompare(className.get(b) ?? "", "nl")))}${own.length ? `; ${own.join(", ")}` : ""}`,
        mine: own.length > 0,
      });
    }
  }

  if (input.activities) {
    const mine = new Map(teacherId ? teacherActivities(data, input.activities, teacherId).map((x) => [x.activity.id, x.companion]) : []);
    const teacherName = new Map(data.teachers.map((t) => [t.id, t.name]));
    for (const a of sortedActivities(input.activities)) {
      const companion = mine.get(a.id);
      const detail = activityDetail(a, names, teacherName, companion);
      for (const date of schoolDays(data, a.date < from ? from : a.date, (a.until ?? a.date) > until ? until : (a.until ?? a.date))) {
        events.push({ key: `activiteit:${a.id}:${date}`, date, kind: "activiteit", title: a.name, detail, mine: companion !== undefined });
      }
    }
  }

  const order: Record<YearEventKind, number> = { vrij: 0, activiteit: 1, examen: 2, klassenraad: 3, oudercontact: 4 };
  return events.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || a.title.localeCompare(b.title, "nl"));
}

function activityDetail(
  a: { part: string | null; classIds: string[]; teacherIds: string[] },
  names: (ids: string[]) => string,
  teacherName: Map<string, string>,
  companion: boolean | undefined,
): string {
  return [
    a.part,
    a.classIds.length ? `${names(a.classIds)} ${a.classIds.length === 1 ? "gaat" : "gaan"} mee` : "",
    companion ? "jij begeleidt" : a.teacherIds.length ? `begeleiding: ${a.teacherIds.map((t) => teacherName.get(t) ?? "?").join(", ")}` : "",
    companion === false ? "een klas van jou gaat mee" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

/**
 * De lijst voor onder de maanden: elke vakantie of vrije periode één keer (met haar periode), examens
 * als één blok van de eerste tot de laatste dag, klassenraden en oudercontact per dag.
 */
export function yearAgenda(data: SchoolData, events: YearEvent[], startYear: number): YearAgendaItem[] {
  const { from, until } = schoolYearRange(startYear);
  const items: YearAgendaItem[] = [];
  holidaysOf(data.grid).forEach((h, i) => {
    if (h.end < from || h.start > until || !events.some((e) => e.key.startsWith(`vrij:${i}:`))) return;
    const what = holidayDetail(h, data.classes);
    const weekdays = weekdaysOf(h);
    const detail = `${what === "vrij" ? "Hele school vrij" : what[0].toUpperCase() + what.slice(1)}${weekdays && h.start !== h.end ? `, telkens ${weekdaysLabel(weekdays)}` : ""}`;
    items.push({ key: `vrij:${i}`, from: h.start, until: h.end, kind: "vrij", title: h.name, detail, mine: false });
  });
  const exams = events.filter((e) => e.kind === "examen");
  if (exams.length > 0) {
    items.push({
      key: "examens",
      from: exams[0].date,
      until: exams.at(-1)!.date,
      kind: "examen",
      title: exams[0].title,
      detail: `${exams.length === 1 ? "1 examendag" : `${exams.length} examendagen`}${exams.some((e) => e.mine) ? `, ${exams.filter((e) => e.mine).length} voor jou` : ""}`,
      mine: exams.some((e) => e.mine),
    });
  }
  const seen = new Set<string>();
  for (const e of events) {
    if (e.kind !== "activiteit") continue;
    const id = e.key.split(":")[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const days = events.filter((x) => x.key.startsWith(`activiteit:${id}:`));
    items.push({ key: `activiteit:${id}`, from: days[0].date, until: days.at(-1)!.date, kind: "activiteit", title: e.title, detail: e.detail, mine: e.mine });
  }
  for (const e of events) if (e.kind === "klassenraad" || e.kind === "oudercontact") items.push({ key: e.key, from: e.date, until: e.date, kind: e.kind, title: e.title, detail: e.detail, mine: e.mine });
  return items.sort((a, b) => a.from.localeCompare(b.from) || a.until.localeCompare(b.until));
}

/** De weken van een maand voor een raster (maandag eerst), met null voor dagen buiten de maand. */
export function monthWeeks(year: number, month: number, days: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const weeks: (string | null)[][] = [];
  let week: (string | null)[] = Array(days).fill(null);
  for (let d = first; d.getUTCMonth() === month; d = addDays(d, 1)) {
    const w = weekday(d);
    if (w === 0 && week.some(Boolean)) {
      weeks.push(week);
      week = Array(days).fill(null);
    }
    if (w < days) week[w] = isoDate(d);
  }
  if (week.some(Boolean)) weeks.push(week);
  return weeks;
}

/** Hoeveel lesdagen het schooljaar telt (dagen zonder vrije dag voor de hele school). */
export function schoolDayCount(data: SchoolData, events: YearEvent[], startYear: number): number {
  const { from, until } = schoolYearRange(startYear);
  const free = new Set(events.filter((e) => e.kind === "vrij" && e.wholeDay).map((e) => e.date));
  return schoolDays(data, from, until).filter((d) => !free.has(d)).length;
}
