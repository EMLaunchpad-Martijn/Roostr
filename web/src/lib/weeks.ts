// A- en B-weken: een lesopdracht staat elke week, of alleen in de A-week of de B-week.
// Dezelfde regels als de solver (solver/roostr_solver/feasibility.py: weeks_of, in_week, week_count).
import type { Lesson, TimeGrid } from "./types";

export type Week = "A" | "B";
export const WEEKS: Week[] = ["A", "B"];

type WithLessons = { lessons: Pick<Lesson, "week">[] };

/** Heeft deze school lessen die maar om de twee weken staan? */
export const usesWeeks = (school: WithLessons): boolean => school.lessons.some((l) => l.week === "A" || l.week === "B");

/** De weken van het rooster: A en B zodra één les maar om de twee weken staat, anders één gewone week (null). */
export const weeksOf = (school: WithLessons): (Week | null)[] => (usesWeeks(school) ? WEEKS : [null]);

/** Staat deze les in deze week? Zonder week (null) telt elke les. */
export const inWeek = (lesson: Pick<Lesson, "week">, week: Week | null): boolean => !lesson.week || week === null || lesson.week === week;

/** In hoeveel weken van het rooster de les staat: een les van elke week telt in een A/B-rooster dubbel. */
export const weekCount = (school: WithLessons, lesson: Pick<Lesson, "week">): number => (lesson.week ? 1 : weeksOf(school).length);

/** Kunnen deze twee lessen in dezelfde week staan? Een A-les en een B-les botsen nooit. */
export const weeksOverlap = (a: Pick<Lesson, "week">, b: Pick<Lesson, "week">): boolean => !a.week || !b.week || a.week === b.week;

export const weekName = (week: Week | null | undefined): string => (week ? `week ${week}` : "elke week");

/** "A", "week b", "B-week" -> de week; "elke week", "" -> null; iets anders -> undefined. */
export function parseWeek(raw: string): Week | null | undefined {
  const text = raw.trim().toLowerCase().replace(/[\s.-]+/g, "");
  if (text === "" || ["elke", "elkeweek", "alle", "alleweken", "wekelijks", "ab", "a+b", "aenb", "beide"].includes(text)) return null;
  const m = /^(?:week)?([ab])(?:week)?$/.exec(text);
  return m ? (m[1].toUpperCase() as Week) : undefined;
}

// ── Welke kalenderweek is een A-week? ───────────────────────────────────────

const DAY = 24 * 60 * 60 * 1000;

/** De maandag van de week waarin `date` valt (UTC-rekenwerk, dus zonder zomertijdsprongen). */
export function mondayOf(date: Date): Date {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d;
}

/** "2026-09-01" -> datum om middernacht UTC, of null als het geen geldige datum is. */
export function parseIsoDate(value: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d : null;
}

/**
 * De maandag van een A-week. De school kiest zelf een datum (dagindeling); zonder
 * keuze is de week van 1 september van het lopende schooljaar een A-week.
 */
export function aWeekStart(grid: Pick<TimeGrid, "a_week_start">, today: Date = new Date()): Date {
  const chosen = parseIsoDate(grid.a_week_start);
  if (chosen) return new Date(Date.UTC(chosen.getUTCFullYear(), chosen.getUTCMonth(), chosen.getUTCDate() - ((chosen.getUTCDay() + 6) % 7)));
  const year = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1;
  return mondayOf(new Date(year, 8, 1));
}

/** Is de week van `date` een A-week of een B-week? De weken wisselen elke kalenderweek af. */
export function weekOfDate(grid: Pick<TimeGrid, "a_week_start">, date: Date = new Date()): Week {
  const weeks = Math.round((mondayOf(date).getTime() - aWeekStart(grid, date).getTime()) / (7 * DAY));
  return weeks % 2 === 0 ? "A" : "B";
}

/** Lesuren in de drukste week. Lessen met dezelfde cluster staan tegelijk en tellen één keer als `clusters` aan staat. */
export function busiestWeekHours(lessons: Pick<Lesson, "week" | "hours" | "cluster">[], clusters = false): number {
  const weeks = weeksOf({ lessons });
  return Math.max(
    ...weeks.map((week) => {
      const seen = new Set<string>();
      let hours = 0;
      for (const lesson of lessons) {
        if (!inWeek(lesson, week)) continue;
        if (clusters && lesson.cluster) {
          if (seen.has(lesson.cluster)) continue;
          seen.add(lesson.cluster);
        }
        hours += lesson.hours;
      }
      return hours;
    }),
  );
}
