/** "Mijn week": de dagen van één leerkracht naast elkaar, met wat er die week verandert. */
import { addDays, isoDate, parseIsoDate, shortDate } from "./holidays";
import type { MyDay } from "./my-day";

/** Dezelfde dag, zoveel weken verder (of terug met een negatief getal). */
export function shiftWeeks(date: string, weeks: number): string {
  const d = parseIsoDate(date);
  return d ? isoDate(addDays(d, weeks * 7)) : date;
}

/** "11 tot 15 januari 2027", "29 maart tot 2 april 2027" of "28 december 2026 tot 1 januari 2027". */
export function weekRangeText(dates: string[]): string {
  if (dates.length === 0) return "";
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (first === last) return shortDate(first, true);
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  const sameMonth = sameYear && first.slice(5, 7) === last.slice(5, 7);
  const start = sameMonth ? String(Number(first.slice(8, 10))) : shortDate(first, !sameYear);
  return `${start} tot ${shortDate(last, true)}`;
}

/** Eén zin over de hele week: hoeveel lessen, overnames en wat er wegvalt. `label` noemt de week ("Volgende week"). */
export function weekSummaryText(days: (MyDay | null)[], label = "Deze week"): string {
  const open = days.filter((d): d is MyDay => !!d && !d.closed);
  if (open.length === 0) return `${label} is er geen les.`;
  const entries = open.flatMap((d) => d.entries);
  const lessons = entries.filter((e) => (e.kind === "les" || e.kind === "overname") && e.status !== "vervalt").length;
  const extra = entries.filter((e) => e.kind === "overname").length;
  const off = entries.filter((e) => e.status === "vervalt").length;
  const parts = [lessons === 1 ? "1 les" : `${lessons} lessen`];
  if (extra > 0) parts.push(extra === 1 ? "1 overname" : `${extra} overnames`);
  if (off > 0) parts.push(`${off} ${off === 1 ? "onderdeel valt" : "onderdelen vallen"} weg`);
  const absent = open.filter((d) => d.absence).length;
  if (absent > 0) parts.push(absent === 1 ? "1 dag afwezig" : `${absent} dagen afwezig`);
  const last = parts.pop();
  return `${label}: ${parts.length ? `${parts.join(", ")} en ${last}` : last}.`;
}
