/**
 * Een nieuwe, eigen school met een paar antwoorden al ingevuld: hoeveel lesuren per dag, of de
 * woensdagnamiddag vrij is, de klassen (met een eigen klaslokaal) en de Vlaamse schoolvakanties.
 * Alles blijft daarna aan te passen bij Gegevens.
 */
import { flemishHolidays } from "./holidays";
import { splitNames } from "./lesson-table";
import { blankClass, roomsForClasses } from "./school-edit";
import type { SchoolData } from "./school-schema";
import type { Slot, TimeGrid } from "./types";

export const MIN_PERIODS = 5;
export const MAX_PERIODS = 10;
export const MAX_START_CLASSES = 60;

/** De begintijden van de standaard Vlaamse dag (8 lesuren van 50 minuten), met twee lesuren na 15.35 erbij. */
const STARTS = ["8.25", "9.15", "10.20", "11.10", "12.55", "13.45", "14.45", "15.35", "16.25", "17.15"];

export type NewSchoolChoices = {
  periods: number;
  wednesdayAfternoonFree: boolean;
  /** Namen van klassen, gescheiden door komma's of nieuwe regels. */
  classes: string;
  roomPerClass: boolean;
  /** Het beginjaar van het schooljaar waarvan de Vlaamse vakanties erin komen, of null. */
  holidaysYear: number | null;
};

export const defaultChoices = (startYear: number): NewSchoolChoices => ({
  periods: 8,
  wednesdayAfternoonFree: true,
  classes: "",
  roomPerClass: true,
  holidaysYear: startYear,
});

/** Het schooljaar (beginjaar) waarin deze dag valt: vanaf augustus het nieuwe, want dan begint de voorbereiding. */
export function currentSchoolYear(today: string): number {
  const [year, month] = today.split("-").map(Number);
  return month >= 8 ? year : year - 1;
}

export function newSchoolData(choices: NewSchoolChoices): SchoolData {
  const n = Math.min(MAX_PERIODS, Math.max(MIN_PERIODS, Math.round(choices.periods)));
  const lunchAfter = 3;
  const closed: Slot[] = [];
  if (choices.wednesdayAfternoonFree) for (let p = lunchAfter + 1; p < n; p++) closed.push({ day: 2, period: p });
  const grid: TimeGrid = {
    days: ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag"],
    periods: STARTS.slice(0, n),
    closed,
    breaks_after: [1, 5].filter((p) => p < n - 1),
    lunch_after: lunchAfter < n - 1 ? lunchAfter : undefined,
    ...(choices.holidaysYear ? { holidays: flemishHolidays(choices.holidaysYear) } : {}),
  };
  const classes = splitNames(choices.classes)
    .slice(0, MAX_START_CLASSES)
    .map((name) => name.slice(0, 40))
    .map((name) => blankClass(name));
  const data: SchoolData = { grid, teachers: [], classes, rooms: [], lessons: [] };
  return choices.roomPerClass ? roomsForClasses(data).data : data;
}
