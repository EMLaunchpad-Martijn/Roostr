// Het agenda-abonnement van een leerkracht: een geheime link die Outlook, Google Agenda of de agenda
// op de telefoon elke paar uur opnieuw ophaalt. Erin staat de eigen dag zoals bij Mijn dag: lessen
// (met wat wegvalt en wat erbij komt door vervangingen), toezichten, begeleiding, reservaties,
// klassenraden, het oudercontact, examens en activiteiten, van een week geleden tot een paar weken vooruit.
import { periodTimes, type OneOffEvent } from "./ical";
import type { DayEntry, MyDay } from "./my-day";
import type { SchoolData } from "./school-schema";

// Zoveel dagen terug en vooruit staan in het abonnement.
export const FEED_DAYS_BACK = 7;
export const FEED_DAYS_AHEAD = 56;

const hm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Begin en einde van een onderdeel van de dag ("08:25", "09:15"), of null voor een hele dag. */
export function entryTimes(grid: Pick<SchoolData["grid"], "periods" | "lunch_after">, entry: Pick<DayEntry, "at" | "when" | "kind">): { start: string; end: string } | null {
  // Een tijd in de tekst ("16.00 tot 16.20"): die gaat voor.
  const m = /(\d{1,2})[.:](\d{2})\D+(\d{1,2})[.:](\d{2})/.exec(entry.when);
  if (m) return { start: `${m[1].padStart(2, "0")}:${m[2]}`, end: `${m[3].padStart(2, "0")}:${m[4]}` };
  const times = periodTimes(grid.periods);
  const last = times.length - 1;
  const lunch = grid.lunch_after ?? Math.floor(times.length / 2) - 1;
  const span = (from: number, to: number) => {
    const a = times[from];
    const b = times[to];
    return a && b ? { start: hm(a.start), end: hm(b.end) } : null;
  };
  if (entry.when === "voormiddag") return span(0, lunch);
  if (entry.when === "namiddag") return span(lunch + 1, last);
  if (entry.at === -1) {
    // Toezicht voor de eerste les: het kwartier ervoor.
    const first = times[0];
    return first ? { start: hm(first.start - 15), end: hm(first.start) } : null;
  }
  if (entry.at % 2 === 1) {
    // Een pauze: van het einde van het lesuur ervoor tot het begin van het volgende.
    const before = times[(entry.at - 1) / 2];
    const after = times[(entry.at + 1) / 2];
    if (!before) return null;
    const end = after && after.start > before.end ? after.start : before.end + 15;
    return { start: hm(before.end), end: hm(end) };
  }
  if (entry.at >= 0 && entry.at % 2 === 0) {
    const t = times[entry.at / 2];
    return t ? { start: hm(t.start), end: hm(t.end) } : null;
  }
  return null;
}

const prefix: Record<DayEntry["status"], string> = { gewoon: "", vervalt: "Valt weg: ", erbij: "" };

/** De afspraken voor het abonnement uit de dagen van één leerkracht. */
export function feedEvents(data: Pick<SchoolData, "grid">, days: { date: string; day: MyDay }[], teacherId: string): OneOffEvent[] {
  const out: OneOffEvent[] = [];
  for (const { date, day } of days) {
    for (const entry of day.entries) {
      const time = entryTimes(data.grid, entry);
      out.push({
        // Vast per dag en onderdeel, zodat de agenda een gewijzigde afspraak bijwerkt in plaats van te verdubbelen.
        uid: `${teacherId}-${date}-${entry.key}`.replace(/[^A-Za-z0-9_.-]/g, "-"),
        date,
        start: time?.start ?? "",
        end: time?.end ?? "",
        summary: `${prefix[entry.status]}${entry.title}`,
        location: entry.place || undefined,
        description: [entry.when, entry.note].filter(Boolean).join("\n") || undefined,
      });
    }
  }
  return out;
}

/** Een nieuwe geheime sleutel voor de link van het abonnement (32 tekens). */
export function newFeedToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const isFeedToken = (value: string) => /^[A-Za-z0-9_-]{32}$/.test(value);
