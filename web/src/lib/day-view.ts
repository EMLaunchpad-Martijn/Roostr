// Op een smal scherm (telefoon) toont het rooster één dag tegelijk in plaats van de hele week.

const weekdays = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];

/** De plaats van vandaag in de lesdagen van de school; null in het weekend of op een dag zonder les. */
export function todayIndex(days: string[], date: Date): number | null {
  const name = weekdays[date.getDay()];
  const index = days.findIndex((day) => day.trim().toLowerCase() === name);
  return index >= 0 ? index : null;
}

/** "Maandag" -> "Ma"; twee dagen met dezelfde eerste letters krijgen er drie ("Dinsdag" en "Dit" -> "Din", "Dit"). */
export function dayShort(days: string[], index: number): string {
  const short = (day: string, n: number) => day.trim().slice(0, n);
  const two = short(days[index] ?? "", 2);
  const clash = days.some((day, i) => i !== index && short(day, 2).toLowerCase() === two.toLowerCase());
  return clash ? short(days[index], 3) : two;
}

export type DayChoice = number | "week" | null;

/** Welke dag het rooster toont: de gekozen dag, anders vandaag, anders de eerste lesdag. null = de hele week. */
export function shownDay(narrow: boolean, choice: DayChoice, today: number | null, dayCount: number): number | null {
  if (!narrow || choice === "week" || dayCount === 0) return null;
  const day = choice ?? today ?? 0;
  return day < dayCount ? day : 0;
}
