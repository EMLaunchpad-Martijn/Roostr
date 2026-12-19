/**
 * Het weekrooster van een klas voor ouders en leerlingen, achter een geheime link. Alleen het geplande rooster
 * met vakken, lokalen en (als de school dat wil) leerkrachten, en de vrije dagen. Geen afwezigheden, geen
 * vervangingen, geen opmerkingen en geen begeleiding van leerlingen: die horen niet op een openbare pagina.
 */
import { scheduleOn } from "./approval";
import { classWeek, type ClassWeekCell } from "./class-day";
import { addDays, classesOf, freeFor, holidaysOf, isoDate, onWeekday, parseIsoDate, partOf, partOfPeriod } from "./holidays";
import type { PictoChoices } from "./pictos";
import type { SchoolData } from "./school-schema";
import { weekOn } from "./substitutions";
import type { Placement } from "./types";
import type { ScheduleStatus } from "./approval";

export type PublicDay = { date: string; label: string; note: string | null };
export type PublicWeek = { monday: string; days: PublicDay[]; cells: ClassWeekCell[][][]; week: "A" | "B" | null; hasSchedule: boolean };

type ScheduleLike = { status: ScheduleStatus; validFrom?: string | null; placements: Placement[] };

const dayLabel = new Intl.DateTimeFormat("nl-BE", { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" });

/** De maandag (ISO) van de week waarin deze dag valt; ongeldige invoer geeft de week van `fallback`. */
export function mondayIso(value: string | null | undefined, fallback: string): string {
  const d = parseIsoDate(value ?? "") ?? parseIsoDate(fallback)!;
  return isoDate(addDays(d, -((d.getUTCDay() + 6) % 7)));
}

/** De week die ouders standaard zien: deze week, of in het weekend al de volgende. */
export function defaultMonday(today: string): string {
  const d = parseIsoDate(today)!;
  const weekend = d.getUTCDay() === 6 || d.getUTCDay() === 0;
  return isoDate(addDays(parseIsoDate(mondayIso(today, today))!, weekend ? 7 : 0));
}

/** De maandag een aantal weken voor of na deze maandag. */
export const shiftWeek = (monday: string, weeks: number) => isoDate(addDays(parseIsoDate(monday)!, weeks * 7));

/** Waarom een klas op deze dag (een deel van de dag) geen les heeft, of null. */
function freeNote(data: SchoolData, classId: string, date: string): string | null {
  const notes: string[] = [];
  for (const h of holidaysOf(data.grid)) {
    if (!(h.start <= date && date <= h.end && onWeekday(h, date))) continue;
    const classes = classesOf(h);
    if (classes && !classes.includes(classId)) continue;
    const part = partOf(h);
    notes.push(part ? `${h.name} (${part})` : h.name);
  }
  return notes.length ? [...new Set(notes)].join(", ") : null;
}

/**
 * Het weekrooster van een klas in de week van `monday`. Elke dag gebruikt het rooster dat dan geldt (een
 * roosterwissel midden in de week kan), en de week A of B van die dag. Lessen op een vrije dag of in een vrij
 * dagdeel van de klas vallen weg.
 */
export function publicWeek(
  data: SchoolData,
  schedules: ScheduleLike[],
  classId: string,
  monday: string,
  options: { showTeachers: boolean; pictos: PictoChoices | null },
): PublicWeek {
  const start = parseIsoDate(monday)!;
  const holidays = holidaysOf(data.grid);
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const days: PublicDay[] = [];
  const cells: ClassWeekCell[][][] = [];
  let hasSchedule = false;
  data.grid.days.forEach((_, day) => {
    const d = addDays(start, day);
    const date = isoDate(d);
    days.push({ date, label: dayLabel.format(d), note: freeNote(data, classId, date) });
    const schedule = scheduleOn(schedules, date);
    if (!schedule) {
      cells.push(data.grid.periods.map(() => []));
      return;
    }
    hasSchedule = true;
    // Telt voor deze klas: is zij vrij (de hele school of alleen zij), dan valt ook een les met andere klassen weg.
    const placements = schedule.placements.filter(
      (p) => p.day === day && lessons.has(p.lesson_id) && !freeFor(holidays, d, partOfPeriod(data.grid, p.period), [classId]),
    );
    const week = classWeek(data, placements, classId, weekOn(data, date), options.pictos);
    cells.push(week[day].map((cell) => (options.showTeachers ? cell : cell.map((c) => ({ ...c, teacher: "" })))));
  });
  return { monday, days, cells, week: weekOn(data, monday), hasSchedule };
}
