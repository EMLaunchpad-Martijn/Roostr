import type { TimeGrid } from "./types";

/**
 * Verspringende middagpauze: niet alle klassen eten tegelijk. De school kiest de lesuren waarin de pauze kan vallen
 * (bv. het 5de en 6de); elke klas en leerkracht houdt er elke dag minstens één van vrij. Zelfde regel als
 * `lunch_periods` in solver/roostr_solver/feasibility.py.
 */
export function lunchPeriods(grid: Pick<TimeGrid, "periods" | "lunch_window">): number[] {
  const window = [...new Set((grid.lunch_window ?? []).filter((p) => p >= 0 && p < grid.periods.length))].sort((a, b) => a - b);
  return window.length >= 2 ? window : [];
}

/** [4, 5] -> "lesuur 5 en 6". */
export function lunchText(window: number[]): string {
  const nums = window.map((p) => String(p + 1));
  return nums.length === 1 ? `lesuur ${nums[0]}` : `lesuur ${nums.slice(0, -1).join(", ")} en ${nums[nums.length - 1]}`;
}

/** Zet een lesuur in of uit het venster van de pauze. Een venster van één lesuur blijft bewaard zolang je kiest. */
export function toggleLunchPeriod(grid: TimeGrid, period: number): TimeGrid {
  const current = grid.lunch_window ?? [];
  const next = current.includes(period) ? current.filter((p) => p !== period) : [...current, period].sort((a, b) => a - b);
  return { ...grid, lunch_window: next };
}
