// Voormiddag of namiddag per lesopdracht: LO liefst niet in het eerste uur na de middag,
// wiskunde liefst in de voormiddag, praktijk alleen in de namiddag. Dezelfde regels als de
// solver (feasibility.py: morning_periods, moment_of, in_moment).

import { lastMorningPeriod } from "./holidays";
import type { Lesson, LessonMoment, TimeGrid } from "./types";

export type DayHalf = "voormiddag" | "namiddag";

type Grid = Pick<TimeGrid, "periods" | "lunch_after">;

/** Het deel van de dag dat de les vraagt en of dat een harde regel is. */
export function momentOf(lesson: Pick<Lesson, "moment">): { part: DayHalf | null; strict: boolean } {
  const moment = lesson.moment;
  if (!moment) return { part: null, strict: false };
  const strict = moment.startsWith("enkel_");
  return { part: moment.replace("enkel_", "") as DayHalf, strict };
}

/** Valt dit lesuur in de voormiddag? Tot en met het lesuur vóór de middagpauze. */
export function isMorning(grid: Grid, period: number): boolean {
  return period <= lastMorningPeriod(grid);
}

/** Staat dit lesuur in het deel van de dag dat de les vraagt? Zonder moment altijd. */
export function inMoment(grid: Grid, lesson: Pick<Lesson, "moment">, period: number): boolean {
  const { part } = momentOf(lesson);
  if (!part) return true;
  return isMorning(grid, period) === (part === "voormiddag");
}

/** "liefst in de voormiddag", "alleen in de namiddag" of "" zonder moment. */
export function momentLabel(lesson: Pick<Lesson, "moment">): string {
  const { part, strict } = momentOf(lesson);
  if (!part) return "";
  return `${strict ? "alleen" : "liefst"} in de ${part}`;
}

/** De keuzes in de lijst van lesopdrachten. */
export const momentOptions: { value: LessonMoment | ""; label: string }[] = [
  { value: "", label: "Om het even" },
  { value: "voormiddag", label: "Liefst voormiddag" },
  { value: "namiddag", label: "Liefst namiddag" },
  { value: "enkel_voormiddag", label: "Alleen voormiddag" },
  { value: "enkel_namiddag", label: "Alleen namiddag" },
];

/** Herkent wat iemand in Excel typt: "vm", "liefst voormiddag", "alleen namiddag", "nm!"… */
export function parseMoment(raw: unknown): LessonMoment | null {
  const text = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!text) return null;
  const morning = /voormiddag|ochtend|\bvm\b/.test(text);
  const afternoon = /namiddag|na de middag|\bnm\b/.test(text);
  if (morning === afternoon) return null;
  const strict = /alleen|enkel|altijd|moet|verplicht|!/.test(text);
  const part: DayHalf = morning ? "voormiddag" : "namiddag";
  return strict ? `enkel_${part}` : part;
}

/** Hoe het moment in Excel staat (zelfde woorden als de keuzelijst), leeg zonder moment. */
export function momentText(moment: LessonMoment | null | undefined): string {
  if (!moment) return "";
  return momentOptions.find((o) => o.value === moment)?.label ?? "";
}
