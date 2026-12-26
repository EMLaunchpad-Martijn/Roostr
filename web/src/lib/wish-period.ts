// De periode waarin leerkrachten zelf wensen kunnen doorgeven. Zonder periode kan
// dat altijd; met een periode alleen van de eerste tot en met de laatste dag.
import { longDate, parseIsoDate } from "./holidays";

/** Eerste en laatste dag, als "2027-05-03". */
export type WishPeriod = { from: string; until: string };

export type WishPeriodState = "altijd" | "nog_niet" | "open" | "voorbij";

// Een schooldag begint en eindigt volgens de klok in België.
export const schoolTimeZone = "Europe/Brussels";

const DAY = 24 * 60 * 60 * 1000;

/** De dag van een tijdstip als "2027-05-03", volgens de klok van de school. */
export function dayOf(moment: Date, timeZone = schoolTimeZone): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(moment);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Leest de periode die de roostermaker instelt. `null` (of twee lege datums) betekent:
 * geen vaste periode. Geeft een melding terug als de datums niet kloppen.
 */
export function cleanWishPeriod(input: unknown): { ok: true; value: WishPeriod | null } | { ok: false; error: string } {
  if (input === null || input === undefined) return { ok: true, value: null };
  if (typeof input !== "object") return { ok: false, error: "De periode kon niet gelezen worden." };
  const raw = input as Record<string, unknown>;
  const from = typeof raw.from === "string" ? raw.from.trim() : "";
  const until = typeof raw.until === "string" ? raw.until.trim() : "";
  if (!from && !until) return { ok: true, value: null };
  if (!from || !until) return { ok: false, error: "Kies een eerste en een laatste dag." };
  const a = parseIsoDate(from);
  const b = parseIsoDate(until);
  const sane = (d: Date | null) => d !== null && d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100;
  if (!sane(a) || !sane(b)) return { ok: false, error: "Die datum bestaat niet." };
  if (until < from) return { ok: false, error: "De laatste dag ligt voor de eerste dag." };
  return { ok: true, value: { from, until } };
}

export function wishPeriodState(period: WishPeriod | null, today: string): WishPeriodState {
  if (!period) return "altijd";
  if (today < period.from) return "nog_niet";
  return today > period.until ? "voorbij" : "open";
}

/** Hoeveel dagen na vandaag de periode nog loopt: 0 op de laatste dag. */
export function daysLeft(period: WishPeriod, today: string): number {
  const a = parseIsoDate(today);
  const b = parseIsoDate(period.until);
  return a && b ? Math.round((b.getTime() - a.getTime()) / DAY) : 0;
}

/** "vrijdag 14 mei", met het jaar erbij als dat een ander jaar is dan vandaag. */
export function dayName(value: string, today: string): string {
  const long = longDate(value);
  return value.slice(0, 4) === today.slice(0, 4) ? long.replace(/ \d{4}$/, "") : long;
}

function countdown(period: WishPeriod, today: string): string {
  const left = daysLeft(period, today);
  if (left === 0) return " Vandaag is de laatste dag.";
  if (left === 1) return " Morgen is de laatste dag.";
  return left <= 7 ? ` Nog ${left} dagen.` : "";
}

/** Wat een leerkracht leest over de periode. Niets als er geen periode is. */
export function wishPeriodForTeacher(period: WishPeriod | null, today: string): string | null {
  const state = wishPeriodState(period, today);
  if (!period || state === "altijd") return null;
  if (state === "nog_niet") {
    return `Je kan wensen doorgeven vanaf ${dayName(period.from, today)}, tot en met ${dayName(period.until, today)}.`;
  }
  if (state === "open") return `Je kan wensen doorgeven tot en met ${dayName(period.until, today)}.${countdown(period, today)}`;
  return `Wensen doorgeven kon tot en met ${dayName(period.until, today)}. Spreek de roostermaker aan als er toch nog iets moet veranderen.`;
}

/** Waarom een leerkracht nu niets kan doorgeven, of null als het kan. */
export function wishPeriodRefusal(period: WishPeriod | null, today: string): string | null {
  const state = wishPeriodState(period, today);
  if (!period || state === "altijd" || state === "open") return null;
  return state === "nog_niet"
    ? `Wensen doorgeven kan vanaf ${dayName(period.from, today)}.`
    : `Wensen doorgeven kon tot en met ${dayName(period.until, today)}. Spreek de roostermaker aan als er toch nog iets moet veranderen.`;
}

/** Wat de roostermaker leest over de periode. */
export function wishPeriodForPlanner(period: WishPeriod | null, today: string): string {
  const state = wishPeriodState(period, today);
  if (!period || state === "altijd") return "Er is geen vaste periode: leerkrachten kunnen altijd wensen doorgeven.";
  if (state === "nog_niet") {
    return `Leerkrachten kunnen wensen doorgeven vanaf ${dayName(period.from, today)}, tot en met ${dayName(period.until, today)}.`;
  }
  if (state === "open") {
    return `Leerkrachten kunnen nu wensen doorgeven, tot en met ${dayName(period.until, today)}.${countdown(period, today)}`;
  }
  return `De periode liep tot en met ${dayName(period.until, today)}. Leerkrachten kunnen nu geen wensen meer doorgeven.`;
}

/** Viel dit tijdstip in de periode? Zonder periode telt alles. */
export function inWishPeriod(period: WishPeriod | null, moment: Date): boolean {
  if (!period) return true;
  const day = dayOf(moment);
  return day >= period.from && day <= period.until;
}

export type WishProgress = {
  // Leerkrachten met een account, en of ze in deze periode al iets doorgaven.
  linked: number;
  sent: string[];
  missing: string[];
};

/**
 * Wie gaf in deze periode al wensen door, en wie nog niet? Telt alleen leerkrachten
 * met een gekoppeld account: de anderen kunnen zelf niets doorgeven.
 */
export function wishProgress(
  period: WishPeriod | null,
  linked: { teacherId: string; name: string }[],
  requests: { teacherId: string; createdAt: Date }[],
): WishProgress {
  const done = new Set(requests.filter((r) => inWishPeriod(period, r.createdAt)).map((r) => r.teacherId));
  const byName = (a: string, b: string) => a.localeCompare(b, "nl");
  return {
    linked: linked.length,
    sent: linked.filter((l) => done.has(l.teacherId)).map((l) => l.name).sort(byName),
    missing: linked.filter((l) => !done.has(l.teacherId)).map((l) => l.name).sort(byName),
  };
}

/** "2 van de 3 leerkrachten met een account of wenslink gaven in deze periode wensen door." */
export function progressLine(progress: WishProgress, period: WishPeriod | null): string {
  const when = period ? " in deze periode" : "";
  if (progress.linked === 0) return "Er is nog geen leerkracht aan een account gekoppeld en niemand heeft een wenslink, dus niemand kan zelf wensen doorgeven.";
  if (progress.linked === 1) {
    return progress.sent.length === 1
      ? `De enige leerkracht met een account of wenslink gaf${when} wensen door.`
      : `De enige leerkracht met een account of wenslink gaf${when} nog geen wensen door.`;
  }
  if (progress.missing.length === 0) return `Alle ${progress.linked} leerkrachten met een account of wenslink gaven${when} wensen door.`;
  return `${progress.sent.length} van de ${progress.linked} leerkrachten met een account of wenslink gaven${when} wensen door.`;
}

/** Wat op een afgedrukte wenslink staat over de periode: zonder aftellen, want papier blijft liggen. Niets als de periode voorbij is of er geen is. */
export function wishPeriodOnPaper(period: WishPeriod | null, today: string): string | null {
  const state = wishPeriodState(period, today);
  if (!period || state === "altijd" || state === "voorbij") return null;
  if (state === "nog_niet") return `Wensen doorgeven kan vanaf ${dayName(period.from, today)}, tot en met ${dayName(period.until, today)}.`;
  return `Wensen doorgeven kan tot en met ${dayName(period.until, today)}.`;
}
