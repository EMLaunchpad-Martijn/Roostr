// Lesuitval: hoeveel lesuren er over een periode niet door de eigen leerkracht gegeven werden, en wat
// ermee gebeurde (een vervanger, studie of opvang, of de les viel weg). Per maand, per klas en per
// vak, tegenover de lesuren die volgens het rooster gepland waren. Voor de directie (en de inspectie).
// Bewust geen telling per afwezige leerkracht: dit is geen overzicht van wie ziek was.
import { examDaysOf } from "./lesson-count";
import type { ExamPlan } from "./exams";
import { addDays, isoDate, parseIsoDate } from "./holidays";
import type { SchoolData } from "./school-schema";
import { affectedLessons, lessonsOn, relevantSubstitutions, type Absence, type LessonMove, type Substitution, withMoves } from "./substitutions";
import type { Placement } from "./types";
import { brandSheet, kop, type SheetBrand } from "./workbook";
import type { SheetCell, SheetSpec } from "./xlsx-write";

export type LossCounts = {
  // Lesuren volgens het rooster.
  planned: number;
  // Lesuren met een afwezige leerkracht.
  affected: number;
  // Gegeven door een vervanger, of door een collega die ook bij de les is.
  vervanger: number;
  opvang: number;
  vervalt: number;
  // Afwezig, maar er werd niets beslist.
  open: number;
};

export type LossRow = { key: string; label: string; counts: LossCounts };

export type LessonLoss = {
  from: string;
  until: string;
  months: LossRow[];
  classes: LossRow[];
  subjects: LossRow[];
  total: LossCounts;
  // Lesdagen met minstens één afwezige.
  daysWithAbsences: number;
};

type StoredDay = { date: string; absences: Absence[]; substitutions: Substitution[]; moves?: LessonMove[] | null };

export const MAX_LOSS_DAYS = 400;

const monthNames = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const monthName = (key: string, withYear: boolean) => {
  const [y, m] = key.split("-").map(Number);
  return withYear ? `${monthNames[m - 1]} ${y}` : monthNames[m - 1];
};

const empty = (): LossCounts => ({ planned: 0, affected: 0, vervanger: 0, opvang: 0, vervalt: 0, open: 0 });

/** Lesuren die de klas niet van een leerkracht van het vak kreeg: studie of opvang, en lessen die wegvielen. */
export const lostHours = (c: LossCounts) => c.opvang + c.vervalt + c.open;

/** Het aandeel verloren lesuren, als percentage met één cijfer na de komma ("1,8 %"), of "" zonder lessen. */
export function lossShare(c: LossCounts): string {
  if (c.planned === 0) return "";
  return `${((lostHours(c) / c.planned) * 100).toLocaleString("nl-BE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

/**
 * De lesuitval tussen `from` en `until` (beide inbegrepen). `data` zijn de schoolgegevens voor de
 * dagelijkse werking (met de activiteiten), `placementsOn` het rooster dat op een dag gold.
 */
export function lessonLoss(
  data: SchoolData,
  placementsOn: (date: string) => Placement[],
  days: StoredDay[],
  from: string,
  until: string,
  exams: ExamPlan | null = null,
): LessonLoss {
  const months = new Map<string, LossCounts>();
  const classes = new Map<string, LossCounts>();
  const subjects = new Map<string, LossCounts>();
  const total = empty();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const examDays = examDaysOf(exams);
  const bump = (map: Map<string, LossCounts>, key: string, field: keyof LossCounts) => {
    let c = map.get(key);
    if (!c) map.set(key, (c = empty()));
    c[field]++;
  };
  let daysWithAbsences = 0;
  const start = parseIsoDate(from);
  const end = parseIsoDate(until);
  if (!start || !end) return { from, until, months: [], classes: [], subjects: [], total, daysWithAbsences };

  for (let d = start, n = 0; d <= end && n < MAX_LOSS_DAYS; d = addDays(d, 1), n++) {
    const date = isoDate(d);
    const placements = withMoves(data, placementsOn(date), date, byDate.get(date)?.moves ?? undefined);
    if (placements.length === 0) continue;
    const month = date.slice(0, 7);
    const examClasses = examDays.get(date);
    // Een les telt voor de klassen die die dag geen examen hebben.
    const classesOf = (ids: string[]) => (examClasses ? ids.filter((c) => !examClasses.has(c)) : ids);
    const count = (classIds: string[], subject: string, field: keyof LossCounts) => {
      const ids = classesOf(classIds);
      if (ids.length === 0) return;
      total[field]++;
      bump(months, month, field);
      bump(subjects, subject, field);
      for (const c of ids) bump(classes, c, field);
    };
    for (const { lesson } of lessonsOn(data, placements, date)) count(lesson.class_ids, lesson.subject, "planned");
    const stored = byDate.get(date);
    if (!stored || stored.absences.length === 0) continue;
    const affected = affectedLessons(data, placements, date, stored.absences);
    if (affected.length > 0) daysWithAbsences++;
    const decided = relevantSubstitutions(affected, stored.substitutions);
    for (const a of affected) {
      const s = decided.find((x) => x.lessonId === a.lesson.id && x.period === a.period);
      count(a.lesson.class_ids, a.lesson.subject, "affected");
      // Niets beslist, maar een collega van de les is er wel (co-teaching, een begeleider): de les gaat door.
      count(a.lesson.class_ids, a.lesson.subject, s ? s.kind : a.othersPresent.length > 0 ? "vervanger" : "open");
    }
  }

  const className = new Map(data.classes.map((c) => [c.id, c.name]));
  const withYear = new Set([...months.keys()].map((m) => m.slice(0, 4))).size > 1;
  const byLabel = (a: LossRow, b: LossRow) => a.label.localeCompare(b.label, "nl", { numeric: true });
  return {
    from,
    until,
    months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, counts]) => ({ key, label: monthName(key, withYear), counts })),
    classes: [...classes.entries()].filter(([id]) => className.has(id)).map(([key, counts]) => ({ key, label: className.get(key)!, counts })).sort(byLabel),
    subjects: [...subjects.entries()].map(([key, counts]) => ({ key, label: key, counts })).sort((a, b) => lostHours(b.counts) - lostHours(a.counts) || byLabel(a, b)),
    total,
    daysWithAbsences,
  };
}

const header = (first: string) => kop([first, "Gepland", "Met afwezige", "Vervanger of collega", "Studie of opvang", "Valt weg", "Niet geregeld", "Verloren", "Aandeel verloren"]);
const row = (label: string, c: LossCounts): SheetCell[] => [label, c.planned, c.affected, c.vervanger, c.opvang, c.vervalt, c.open, lostHours(c), lossShare(c)];

/** De lesuitval als Excel: per maand, per klas en per vak. */
export function lessonLossSheets(loss: LessonLoss, brand?: SheetBrand): SheetSpec[] {
  const widths = [24, 10, 13, 18, 16, 10, 13, 10, 16];
  const sheet = (name: string, first: string, rows: LossRow[], withTotal: boolean): SheetSpec => {
    const spec: SheetSpec = {
      name,
      frozenRows: 1,
      landscape: true,
      widths,
      rows: [header(first), ...rows.map((r) => row(r.label, r.counts)), ...(withTotal ? [row("Totaal", loss.total)] : [])],
    };
    return brand ? brandSheet(spec, brand) : spec;
  };
  return [sheet("Per maand", "Maand", loss.months, true), sheet("Per klas", "Klas", loss.classes, false), sheet("Per vak", "Vak", loss.subjects, false)];
}
