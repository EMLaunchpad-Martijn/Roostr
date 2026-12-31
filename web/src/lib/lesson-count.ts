// Lessen tellen: hoeveel lesuren van elk vak een klas echt krijgt tussen twee datums, volgens het
// gepubliceerde rooster. Vakanties, vrije (halve) dagen, uitstappen van de klas, de A- en B-week en
// examendagen tellen mee. Voor de jaarplanning van een leerkracht ("hoeveel lessen heb ik nog tot de
// examens?") en voor de roostermaker.
import type { ExamPlan } from "./exams";
import { addDays, freeFor, holidaysOf, isoDate, parseIsoDate, partOfPeriod } from "./holidays";
import { lessonLabel } from "./schedule-check";
import type { SchoolData } from "./school-schema";
import { dayIndexOf, lessonsOn, schoolOpen } from "./substitutions";
import type { Placement } from "./types";
import { brandSheet, kop, type SheetBrand } from "./workbook";
import type { SheetCell, SheetSpec } from "./xlsx-write";

export type LessonCountRow = {
  lessonId: string;
  label: string;
  week: "A" | "B" | null;
  // Lesuren per week volgens de lessentabel.
  perWeek: number;
  // Per maand ("2027-01"), in de volgorde van `months`.
  perMonth: number[];
  total: number;
};

export type LessonCount = { months: string[]; rows: LessonCountRow[]; schoolDays: number };

// Hoogstens iets meer dan een schooljaar tellen.
export const MAX_COUNT_DAYS = 400;

/** De klassen die op een datum examen hebben (die dag geen gewone lessen voor die klassen). */
export function examDaysOf(plan: ExamPlan | null): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  if (!plan) return out;
  const moments = new Map(plan.moments.map((m) => [m.id, m]));
  const exams = new Map(plan.exams.map((e) => [e.id, e]));
  for (const slot of plan.slots) {
    const moment = moments.get(slot.momentId);
    const exam = exams.get(slot.examId);
    if (!moment || !exam) continue;
    const set = out.get(moment.date) ?? new Set<string>();
    for (const c of exam.classIds) set.add(c);
    out.set(moment.date, set);
  }
  return out;
}

/** De eerste examendag vanaf `from`, of null. */
export function nextExamDay(plan: ExamPlan | null, from: string): string | null {
  return [...examDaysOf(plan).keys()].filter((d) => d >= from).sort()[0] ?? null;
}

/** De laatste lesdag voor de eerstvolgende vakantie of vrije dag (een weekdag zonder één open lesuur), of null. */
export function lastDayBeforeBreak(data: Pick<SchoolData, "grid">, from: string, until: string): string | null {
  const start = parseIsoDate(from);
  if (!start) return null;
  let last: string | null = null;
  for (let i = 0; i < MAX_COUNT_DAYS; i++) {
    const date = isoDate(addDays(start, i));
    if (date > until) return null;
    if (dayIndexOf(data.grid, date) === null) continue;
    const open = data.grid.periods.some((_, p) => schoolOpen(data, date, p));
    if (open) last = date;
    else if (last) return last;
  }
  return null;
}

/**
 * Telt de lesuren per lesopdracht van `from` tot en met `until`, voor een leerkracht of een klas (of alles).
 * `data` mag de activiteiten al bevatten (withActivities): dan vallen die lessen ook weg.
 */
export function countLessons(
  data: SchoolData,
  placements: Placement[] | ((date: string) => Placement[]),
  from: string,
  until: string,
  filter: { teacherId?: string | null; classId?: string | null },
  exams: ExamPlan | null = null,
): LessonCount {
  const start = parseIsoDate(from);
  const end = parseIsoDate(until);
  if (!start || !end || until < from) return { months: [], rows: [], schoolDays: 0 };
  const examDays = examDaysOf(exams);
  const wanted = data.lessons.filter(
    (l) => (!filter.teacherId || l.teacher_ids.includes(filter.teacherId)) && (!filter.classId || l.class_ids.includes(filter.classId)),
  );
  const ids = new Set(wanted.map((l) => l.id));
  const months: string[] = [];
  const counts = new Map<string, number[]>(wanted.map((l) => [l.id, []]));
  let schoolDays = 0;
  const holidays = holidaysOf(data.grid);
  for (let i = 0; i < MAX_COUNT_DAYS; i++) {
    const date = isoDate(addDays(start, i));
    if (date > until) break;
    const month = date.slice(0, 7);
    if (months.at(-1) !== month) months.push(month);
    const m = months.length - 1;
    if (dayIndexOf(data.grid, date) === null) continue;
    if (data.grid.periods.some((_, p) => schoolOpen(data, date, p))) schoolDays++;
    const examClasses = examDays.get(date);
    const d = parseIsoDate(date)!;
    // Met een roosterwissel (een gepland rooster) geeft `placements` per dag het rooster dat dan geldt.
    const onDay = typeof placements === "function" ? placements(date) : placements;
    for (const { lesson, placement } of lessonsOn(data, onDay, date)) {
      if (!ids.has(lesson.id)) continue;
      // Een les met meerdere klassen gaat door voor de andere klassen, maar niet voor de gekozen klas als die weg is.
      if (filter.classId && freeFor(holidays, d, partOfPeriod(data.grid, placement.period), [filter.classId])) continue;
      // Op een examendag van de klas zijn er geen gewone lessen.
      if (examClasses && lesson.class_ids.some((c) => examClasses.has(c))) continue;
      const row = counts.get(lesson.id)!;
      row[m] = (row[m] ?? 0) + 1;
    }
  }
  const rows = wanted
    .map((lesson) => {
      const perMonth = months.map((_, m) => counts.get(lesson.id)![m] ?? 0);
      return {
        lessonId: lesson.id,
        label: lessonLabel(data, lesson),
        week: lesson.week ?? null,
        perWeek: lesson.hours,
        perMonth,
        total: perMonth.reduce((a, b) => a + b, 0),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "nl", { numeric: true }));
  return { months, rows, schoolDays };
}

const monthNames = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/** "2027-01" -> "jan 2027" (het jaar alleen als de lijst over twee jaren gaat). */
export function monthLabel(month: string, withYear: boolean): string {
  const [y, m] = month.split("-").map(Number);
  return withYear ? `${monthNames[m - 1]} ${y}` : monthNames[m - 1];
}

/** De telling als Excel-blad: per vak de lesuren per maand en in totaal. */
export function lessonCountSheet(count: LessonCount, brand?: SheetBrand): SheetSpec {
  const withYear = new Set(count.months.map((m) => m.slice(0, 4))).size > 1;
  const sheet: SheetSpec = {
    name: "Lessen",
    frozenRows: 1,
    landscape: count.months.length > 6,
    widths: [30, 10, ...count.months.map(() => 9), 10],
    rows: [
      kop(["Vak en klas", "Per week", ...count.months.map((m) => monthLabel(m, withYear)), "Totaal"]),
      ...count.rows.map((r): SheetCell[] => [`${r.label}${r.week ? ` (week ${r.week})` : ""}`, r.perWeek, ...r.perMonth, r.total]),
    ],
  };
  return brand ? brandSheet(sheet, brand) : sheet;
}
