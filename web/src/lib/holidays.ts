// Vakanties en lesvrije dagen. Op die dagen is er geen les: de agenda slaat ze over en,
// als de school dat kiest, tellen vakantieweken niet mee in de afwisseling van week A en B.
import type { DayPart, Holiday, TimeGrid } from "./types";

const DAY = 24 * 60 * 60 * 1000;

const utc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day));
export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY);

/** Datum als "2026-11-02". */
export const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/** "2026-09-01" -> datum om middernacht UTC, of null als het geen geldige datum is. */
export function parseIsoDate(value: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const d = utc(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? d : null;
}

const months = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const weekdays = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];

/**
 * Een datum zoals mensen hem typen of zoals Excel hem geeft: "2/11/2026", "02-11-26",
 * "2026-11-02", "2 november 2026" of "ma 2 nov 2026". Dag vóór maand, zoals in België.
 */
export function parseDate(raw: string): string | null {
  const text = raw.trim().toLowerCase();
  const iso = parseIsoDate(text.slice(0, 10));
  if (iso && /^\d{4}-\d{2}-\d{2}(t|\s|$)/.test(text)) return isoDate(iso);
  const build = (day: number, month: number, year: number) => {
    const full = year < 100 ? 2000 + year : year;
    const d = utc(full, month - 1, day);
    return full >= 2000 && full <= 2100 && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? isoDate(d) : null;
  };
  const numeric = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2}|\d{4})$/.exec(text);
  if (numeric) return build(Number(numeric[1]), Number(numeric[2]), Number(numeric[3]));
  const words = /^(?:[a-z]+\.?\s+)?(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})$/.exec(text);
  if (words) {
    const month = months.findIndex((m) => m === words[2] || (words[2].length >= 3 && m.startsWith(words[2])));
    if (month >= 0) return build(Number(words[1]), month + 1, Number(words[3]));
  }
  return null;
}

/** "maandag 2 november 2026" */
export function longDate(value: string): string {
  const d = parseIsoDate(value);
  return d ? `${weekdays[d.getUTCDay()]} ${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}` : value;
}

/** "2 november", of "2 november 2026" met `year`. */
export function shortDate(value: string, year = false): string {
  const d = parseIsoDate(value);
  return d ? `${d.getUTCDate()} ${months[d.getUTCMonth()]}${year ? ` ${d.getUTCFullYear()}` : ""}` : value;
}

export const weekdayNames = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];

/** "op donderdag" of "op maandag en donderdag". */
export function weekdaysLabel(days: number[]): string {
  const names = [...days].sort((a, b) => a - b).map((d) => weekdayNames[d] ?? "?");
  return `op ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} en ${names.at(-1)}`}`;
}

/**
 * "op woensdag 11 november 2026" of "van 2 tot en met 8 november 2026"; bij een halve dag komt
 * erbij "in de namiddag" of "telkens in de voormiddag", en bij vaste weekdagen "telkens op donderdag".
 */
export function describePeriod(h: Pick<Holiday, "start" | "end" | "part" | "weekdays">): string {
  const part = partOf(h);
  if (h.start === h.end) return `op ${longDate(h.start)}${part ? ` in de ${part}` : ""}`;
  const days = weekdaysOf(h);
  const half = days ? `, telkens ${weekdaysLabel(days)}${part ? ` in de ${part}` : ""}` : part ? `, telkens in de ${part}` : "";
  const a = parseIsoDate(h.start);
  const b = parseIsoDate(h.end);
  if (!a || !b) return `van ${h.start} tot en met ${h.end}${half}`;
  const sameMonth = a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear();
  const from = sameMonth ? String(a.getUTCDate()) : shortDate(h.start, a.getUTCFullYear() !== b.getUTCFullYear());
  return `van ${from} tot en met ${shortDate(h.end, true)}${half}`;
}

// ── Halve vrije dagen ───────────────────────────────────────────────────────

/** Het dagdeel van een vrije periode; null als de hele dag vrij is. */
export const partOf = (h: Pick<Holiday, "part">): DayPart | null => (h.part === "voormiddag" || h.part === "namiddag" ? h.part : null);

/** Leest "voormiddag", "VM", "namiddag", "nm", "hele dag" of niets. `undefined` als het iets anders is. */
export function parseDayPart(raw: string): DayPart | null | undefined {
  const text = raw.trim().toLowerCase().replace(/[.\s]+/g, " ").trim();
  if (text === "" || /^(de )?(hele|volledige|ganse) dag$|^(heel|hele|volledig|dag|ja|-)$/.test(text)) return null;
  if (/^(de )?(voormiddag|vm|v m|voor|ochtend|morgen|halve dag voormiddag)$/.test(text)) return "voormiddag";
  if (/^(de )?(namiddag|nm|n m|na|middag|halve dag namiddag)$/.test(text)) return "namiddag";
  return undefined;
}

/**
 * Het laatste lesuur van de voormiddag: het lesuur voor de middagpauze, of zonder middagpauze
 * de eerste helft van de dag.
 */
export const lastMorningPeriod = (grid: Pick<TimeGrid, "periods" | "lunch_after">): number =>
  grid.lunch_after ?? Math.ceil(grid.periods.length / 2) - 1;

/** In welk dagdeel dit lesuur valt. */
export const partOfPeriod = (grid: Pick<TimeGrid, "periods" | "lunch_after">, period: number): DayPart =>
  period <= lastMorningPeriod(grid) ? "voormiddag" : "namiddag";

/** De klassen waarvoor een vrije periode geldt; null als ze voor de hele school geldt. */
export const classesOf = (h: Pick<Holiday, "class_ids">): string[] | null => (h.class_ids && h.class_ids.length > 0 ? h.class_ids : null);

/** De weekdagen (0 = maandag) waarop een vrije periode geldt; null als ze elke dag geldt. */
export const weekdaysOf = (h: Pick<Holiday, "weekdays">): number[] | null => (h.weekdays && h.weekdays.length > 0 ? h.weekdays : null);

/** Valt deze dag (ISO) op een van de weekdagen van de periode? Bij één enkele dag tellen de weekdagen niet. */
export const onWeekday = (h: Pick<Holiday, "start" | "end" | "weekdays">, day: string) => {
  const days = weekdaysOf(h);
  if (!days || h.start === h.end) return true;
  const d = parseIsoDate(day);
  return !!d && days.includes((d.getUTCDay() + 6) % 7);
};

const covers = (h: Holiday, day: string, part: DayPart) =>
  h.start <= day && day <= h.end && (partOf(h) === null || partOf(h) === part) && onWeekday(h, day);

/** Is er op deze dag (middernacht UTC) in dit dagdeel voor de hele school geen les? Vrij voor enkele klassen telt hier niet. */
export function freeAt(holidays: Holiday[], date: Date, part: DayPart): boolean {
  const day = isoDate(date);
  return holidays.some((h) => classesOf(h) === null && covers(h, day, part));
}

/**
 * Valt een les van deze klassen op deze dag en in dit dagdeel weg? Ja als de hele school vrij is,
 * of als alle klassen van de les samen vrij zijn (een les met 1A en 1B gaat door als alleen 1A weg is).
 */
export function freeFor(holidays: Holiday[], date: Date, part: DayPart, classIds: string[]): boolean {
  const day = isoDate(date);
  const free = new Set<string>();
  for (const h of holidays) {
    if (!covers(h, day, part)) continue;
    const classes = classesOf(h);
    if (classes === null) return true;
    for (const c of classes) free.add(c);
  }
  return classIds.length > 0 && classIds.every((c) => free.has(c));
}

/**
 * Voor wie een vrije periode geldt, in gewone taal: "de hele school", "het 1ste jaar" (alle klassen
 * die met 1 beginnen), "1A en 1B" of "1A, 1B en 2A".
 */
export function scopeLabel(h: Pick<Holiday, "class_ids">, classes: { id: string; name: string }[]): string {
  const ids = classesOf(h);
  if (ids === null) return "de hele school";
  const chosen = new Set(ids);
  const yearOf = (name: string) => /^\s*(\d+)/.exec(name)?.[1] ?? null;
  const years = new Map<string, string[]>();
  for (const c of classes) {
    const y = yearOf(c.name);
    if (y) years.set(y, [...(years.get(y) ?? []), c.id]);
  }
  const parts: string[] = [];
  const covered = new Set<string>();
  for (const [y, members] of years) {
    if (members.length > 1 && members.every((m) => chosen.has(m))) {
      const n = Number(y);
      parts.push(`het ${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"} jaar`);
      members.forEach((m) => covered.add(m));
    }
  }
  for (const c of classes) if (chosen.has(c.id) && !covered.has(c.id)) parts.push(c.name);
  if (parts.length === 0) return "geen klas";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} en ${parts.at(-1)}`;
}

/** Staat er een halve vrije dag in de lijst? */
export const hasHalfDays = (holidays: Holiday[]): boolean => holidays.some((h) => partOf(h) !== null);

/** De vrije dagen van de school: alleen geldige periodes, op datum gesorteerd. */
export function holidaysOf(grid: Pick<TimeGrid, "holidays">): Holiday[] {
  return (grid.holidays ?? [])
    .filter((h) => parseIsoDate(h.start) && parseIsoDate(h.end) && h.start <= h.end)
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/** De vakantie of vrije dag waarin deze dag (middernacht UTC) valt. Een halve vrije dag telt hier niet: dan is er nog les. */
export function freeDay(holidays: Holiday[], date: Date): Holiday | undefined {
  const day = isoDate(date);
  return holidays.find((h) => h.start <= day && day <= h.end && partOf(h) === null && classesOf(h) === null && onWeekday(h, day));
}

/** Is er van maandag tot en met vrijdag van deze week geen enkele lesdag? */
export function isHolidayWeek(holidays: Holiday[], monday: Date): boolean {
  if (holidays.length === 0) return false;
  for (let i = 0; i < 5; i++) if (!freeDay(holidays, addDays(monday, i))) return false;
  return true;
}

/** Begin, einde, dagdeel en klassen: twee periodes met dezelfde sleutel zijn dezelfde periode. */
export const holidayKey = (h: Pick<Holiday, "start" | "end" | "part" | "class_ids" | "weekdays">) =>
  `${h.start}|${h.end}|${partOf(h) ?? ""}|${[...(classesOf(h) ?? [])].sort().join(",")}|${[...(weekdaysOf(h) ?? [])].sort().join(",")}`;

/** Voegt periodes toe die er nog niet staan (zelfde begin, einde en dagdeel = dezelfde periode). */
export function mergeHolidays(existing: Holiday[], added: Holiday[]): Holiday[] {
  const seen = new Set(existing.map(holidayKey));
  const out = [...existing];
  for (const h of added) {
    if (seen.has(holidayKey(h))) continue;
    seen.add(holidayKey(h));
    out.push(h);
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/** Wat er nu of binnenkort vrij is voor de hele school: de lopende periode, anders de eerstvolgende binnen `days` dagen. */
export function upcomingHoliday(all: Holiday[], today: Date, days = 21): { holiday: Holiday; now: boolean } | null {
  const holidays = all.filter((h) => classesOf(h) === null);
  const day = isoDate(today);
  const limit = isoDate(addDays(today, days));
  const current = holidays.find((h) => h.start <= day && day <= h.end && onWeekday(h, day));
  if (current) return { holiday: current, now: true };
  const next = holidays.filter((h) => h.start > day && h.start <= limit).sort((a, b) => a.start.localeCompare(b.start))[0];
  return next ? { holiday: next, now: false } : null;
}

// ── De Vlaamse schoolvakanties ──────────────────────────────────────────────

/** Paaszondag (gregoriaanse kalender). */
export function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month - 1, day);
}

const mondayOfWeek = (date: Date) => addDays(date, -((date.getUTCDay() + 6) % 7));

/**
 * De schoolvakanties en vrije dagen in het Vlaamse secundair onderwijs voor het schooljaar
 * dat in september van `startYear` begint, volgens het Besluit van de Vlaamse Regering
 * houdende de organisatie van het schooljaar in het secundair onderwijs (artikel 7, zoals
 * het geldt vanaf 1 september 2026). Een school kan hiervan afwijken en heeft daarnaast
 * eigen vrije dagen (bv. een pedagogische studiedag): die vult ze zelf aan.
 */
export function flemishHolidays(startYear: number): Holiday[] {
  const period = (name: string, start: Date, days: number): Holiday => ({ name, start: isoDate(start), end: isoDate(addDays(start, days - 1)) });

  // Herfstvakantie: de week waarin 1 november valt; valt 1 november op een zondag, dan vanaf 2 november.
  const nov1 = utc(startYear, 10, 1);
  const autumn = period("Herfstvakantie", nov1.getUTCDay() === 0 ? addDays(nov1, 1) : mondayOfWeek(nov1), 7);

  // Kerstvakantie: twee weken vanaf de maandag van de week van 25 december; valt 25 december
  // op een zaterdag of zondag, dan vanaf de maandag erna.
  const dec25 = utc(startYear, 11, 25);
  const weekend = dec25.getUTCDay() === 6 || dec25.getUTCDay() === 0;
  const christmas = period("Kerstvakantie", weekend ? addDays(mondayOfWeek(dec25), 7) : mondayOfWeek(dec25), 14);

  // Krokusvakantie: de zevende maandag vóór Pasen, één week.
  const easterDay = easter(startYear + 1);
  const carnival = period("Krokusvakantie", addDays(easterDay, -48), 7);

  // Paasvakantie: twee weken vanaf de eerste maandag van april. Valt Pasen in maart, dan vanaf
  // de maandag na Pasen; valt Pasen na 15 april, dan vanaf de tweede maandag vóór Pasen.
  let easterStart: Date;
  if (easterDay.getUTCMonth() === 2) easterStart = addDays(easterDay, 1);
  else if (easterDay.getUTCDate() > 15) easterStart = addDays(easterDay, -13);
  else {
    const april1 = utc(startYear + 1, 3, 1);
    easterStart = addDays(april1, (8 - april1.getUTCDay()) % 7);
  }
  const easterBreak = period("Paasvakantie", easterStart, 14);

  const summer: Holiday = { name: "Zomervakantie", start: isoDate(utc(startYear + 1, 6, 1)), end: isoDate(utc(startYear + 1, 7, 31)) };
  const breaks = [autumn, christmas, carnival, easterBreak, summer];

  const days = [
    period("Wapenstilstand", utc(startYear, 10, 11), 1),
    period("Paasmaandag", addDays(easterDay, 1), 1),
    period("Dag van de Arbeid", utc(startYear + 1, 4, 1), 1),
    period("Hemelvaart en de dag erna", addDays(easterDay, 39), 2),
    period("Pinkstermaandag", addDays(easterDay, 50), 1),
  ].filter((d) => !breaks.some((b) => b.start <= d.start && d.end <= b.end));

  return [...breaks, ...days].sort((a, b) => a.start.localeCompare(b.start));
}

/** Het jaar waarin het lopende schooljaar begon: vanaf augustus telt het nieuwe schooljaar. */
export const schoolYearStart = (today: Date): number => (today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1);
