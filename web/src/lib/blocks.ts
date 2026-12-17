// Blokken: lesuren van één lesopdracht die na elkaar staan, op dezelfde dag en in hetzelfde
// lokaal. Een blokuur is een blok van twee; een blok kan ook drie of vier lesuren tellen.
// Dezelfde regels als de solver (solver/roostr_solver/feasibility.py: block_starts, loose_units, block_word).
import type { Lesson } from "./types";

export const blockSizes = [2, 3, 4] as const;

/** Hoeveel lesuren elk blok van deze les telt (standaard 2: een blokuur). */
export const blockSize = (lesson: Pick<Lesson, "block_size">): number => lesson.block_size ?? 2;

/** Hoeveel blokken van die lengte er hoogstens in de uren van de les passen. */
export const maxBlocks = (hours: number, size: number): number => Math.floor(hours / size);

/** Hoe vaak de les in een week staat als elk blok als één keer telt. */
export const looseUnits = (lesson: Pick<Lesson, "hours" | "double_periods" | "block_size">): number =>
  lesson.hours - (lesson.double_periods ?? 0) * (blockSize(lesson) - 1);

/** "blokuur", "blokuren", "blok van 3 lesuren" of "blokken van 3 lesuren". */
export function blockWord(count: number, size: number): string {
  if (size === 2) return count === 1 ? "blokuur" : "blokuren";
  return `${count === 1 ? "blok" : "blokken"} van ${size} lesuren`;
}

/** "1 blokuur", "2 blokken van 3 lesuren". */
export const blockLabel = (count: number, size: number): string => `${count} ${blockWord(count, size)}`;

const numberWords: Record<number, string> = { 2: "twee", 3: "drie", 4: "vier" };
/** "twee", "drie" of "vier". */
export const sizeWord = (size: number): string => numberWords[size] ?? String(size);

/**
 * Leest een cel met blokken: "2" (twee blokuren), "1x3" of "1 × 3" (één blok van drie lesuren).
 * Een lengte buiten 2 tot 4 of een onleesbare cel geeft null.
 */
export function parseBlocks(raw: string): { count: number; size: number } | null {
  const text = raw.trim().toLowerCase();
  if (!text) return { count: 0, size: 2 };
  const match = /^(\d{1,2})(?:\s*[x×*]\s*(\d))?$/.exec(text);
  if (!match) return null;
  const size = match[2] ? Number(match[2]) : 2;
  if (size < 2 || size > 4) return null;
  return { count: Number(match[1]), size };
}
