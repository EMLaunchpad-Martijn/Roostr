/**
 * Een kopie van de school voor het volgende schooljaar. De gegevens (leerkrachten, klassen, lokalen,
 * lesopdrachten, dagindeling en voorkeuren) gaan mee; de vrije dagen van dit schooljaar niet, want die
 * kloppen volgend jaar niet meer. In de plaats komen, als de school dat wil, de Vlaamse schoolvakanties van
 * het nieuwe schooljaar. Roosters, vervangingen en de rest van de dagelijkse werking blijven bij de oude school.
 */
import { flemishHolidays } from "./holidays";
import type { SchoolData } from "./school-schema";

/** Het schooljaar (beginjaar) dat na deze dag als volgende begint: vanaf september is dat volgend jaar. */
export function nextSchoolYear(today: string): number {
  const [year, month] = today.split("-").map(Number);
  return month >= 9 ? year + 1 : year;
}

export const schoolYearLabel = (startYear: number) => `${startYear}-${startYear + 1}`;

/** De naam die een kopie standaard krijgt: een vorig schooljaar in de naam wordt vervangen. */
export function nextYearName(name: string, startYear: number): string {
  const label = schoolYearLabel(startYear);
  const replaced = name.replace(/\b(19|20)\d{2}\s*[-–/]\s*((19|20)?\d{2})\b/, label);
  return replaced !== name ? replaced : `${name} ${label}`;
}

export function nextYearData(data: SchoolData, startYear: number, withHolidays: boolean): SchoolData {
  const copy = structuredClone(data);
  copy.grid.holidays = withHolidays ? flemishHolidays(startYear) : [];
  return copy;
}
