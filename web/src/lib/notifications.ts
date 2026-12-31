/**
 * Meldingen in Roostr zelf. Ze staan naast de mails (en in de plaats ervan als de school geen mailserver heeft).
 * Een melding draagt nooit een reden of opmerking bij een afwezigheid en nooit gegevens van leerlingen.
 */

export type NotificationKind = "vervanging" | "ruil" | "wensen" | "rooster" | "afwezig" | "goedkeuring" | "begeleiding" | "stage" | "account";

export const notificationLabels: Record<NotificationKind, string> = {
  vervanging: "Vervanging",
  ruil: "Lesuren ruilen",
  wensen: "Wensen",
  rooster: "Nieuw rooster",
  afwezig: "Afwezigheid",
  goedkeuring: "Goedkeuring",
  begeleiding: "Begeleiding",
  stage: "Stages",
  account: "Accounts",
};

export const notificationKinds = Object.keys(notificationLabels) as NotificationKind[];

/** Waarover een soort melding gaat, voor wie kiest welke pushberichten hij wil. */
export const notificationHints: Record<NotificationKind, string> = {
  vervanging: "Je vervangt een collega, een vervanging valt weg of je les verschuift.",
  ruil: "Een collega vraagt om een lesuur te ruilen, of antwoordt op je vraag.",
  wensen: "De roostermaker neemt je wensen over, of niet. Wie de gegevens bewerkt: een collega geeft wensen door.",
  rooster: "Er is een nieuw rooster gepubliceerd.",
  afwezig: "Een collega meldt zich afwezig (alleen voor wie vervangingen regelt).",
  goedkeuring: "Een rooster wacht op je goedkeuring of werd beoordeeld.",
  begeleiding: "Je eigen begeleiding verandert, die van leerlingen uit je klas, of een leerling gaat tijdens je les naar begeleiding.",
  stage: "Een stage die je begeleidt of bezoekt verandert, of een leerling uit je klas gaat op stage.",
  account: "Een collega vraagt via de wenslink een account aan (alleen voor wie de gegevens bewerkt).",
};

/** Stille uren: van dit uur 's avonds tot dat uur 's morgens geen pushberichten (tijd in België). */
export const QUIET_FROM = 21;
export const QUIET_UNTIL = 7;

export type NotificationPreference = { pushOff: NotificationKind[]; quiet: boolean };

export const defaultPreference: NotificationPreference = { pushOff: [], quiet: false };

/** Wat de browser stuurt, nagekeken: alleen bekende soorten, elk één keer. */
export function cleanPreference(input: unknown): NotificationPreference | null {
  if (!input || typeof input !== "object") return null;
  const { pushOff, quiet } = input as { pushOff?: unknown; quiet?: unknown };
  if (!Array.isArray(pushOff) || typeof quiet !== "boolean") return null;
  const off = notificationKinds.filter((k) => pushOff.includes(k));
  return { pushOff: off, quiet };
}

/** Het uur in België op dit moment (0-23). */
export function brusselsHour(now: Date): number {
  const hour = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Brussels" }).format(now);
  return Number(hour);
}

export function inQuietHours(now: Date): boolean {
  const h = brusselsHour(now);
  return h >= QUIET_FROM || h < QUIET_UNTIL;
}

/** Krijgt deze melding een pushbericht? Een testbericht (zonder soort) altijd. */
export function pushWanted(pref: NotificationPreference | undefined, kind: NotificationKind | undefined, now: Date): boolean {
  if (!kind || !pref) return true;
  if (pref.pushOff.includes(kind)) return false;
  return !(pref.quiet && inQuietHours(now));
}

/** Hoogstens zoveel tekens per melding; de rest staat op de pagina waar de melding naartoe leidt. */
export const MAX_NOTIFICATION_TEXT = 300;

/** Meldingen ouder dan dit (dagen) ruimt Roostr op. */
export const NOTIFICATION_DAYS = 60;

export function clipText(text: string, max = MAX_NOTIFICATION_TEXT): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** De tekst van een melding over nieuwe vervangingen: de eerste lessen, en hoeveel er nog bij zijn. */
export function substitutionText(dateText: string, items: string[]): string {
  const shown = items.slice(0, 3).join("; ");
  const more = items.length > 3 ? ` en nog ${items.length - 3}` : "";
  return clipText(`Je vervangt op ${dateText}: ${shown}${more}.`);
}

/** "Op maandag 5 januari verandert je les: Wiskunde 1A van het 8ste naar het 3de lesuur." */
export function movedText(dateText: string, items: string[]): string {
  const shown = items.slice(0, 3).join("; ");
  const more = items.length > 3 ? ` en nog ${items.length - 3}` : "";
  return clipText(`Op ${dateText} ${items.length === 1 ? "verandert je les" : "veranderen je lessen"}: ${shown}${more}.`);
}

/** "Je vervanging op maandag 4 januari valt weg: 2de lesuur: Frans in 1A." */
export function cancelledText(whenText: string, items: string[]): string {
  const shown = items.slice(0, 3).join("; ");
  const more = items.length > 3 ? ` en nog ${items.length - 3}` : "";
  return clipText(`${items.length === 1 ? "Je vervanging" : "Je vervangingen"} ${whenText} ${items.length === 1 ? "valt" : "vallen"} weg: ${shown}${more}.`);
}

export function interimText(teacherName: string, fromText: string, untilText: string): string {
  const period = fromText === untilText ? `op ${fromText}` : `van ${fromText} tot en met ${untilText}`;
  return clipText(`Je bent interim voor ${teacherName}, ${period}: je neemt de lessen en toezichten over.`);
}

/** Alleen een link binnen deze school; anders de startpagina van de school. */
export function safeHref(organizationId: string, href: string): string {
  const root = `/scholen/${organizationId}`;
  return href === root || href.startsWith(`${root}/`) || href.startsWith(`${root}?`) ? href : root;
}

/** "zonet", "12 min. geleden", "3 u geleden", "gisteren", of een datum. */
export function ago(created: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - created.getTime()) / 60_000);
  if (minutes < 1) return "zonet";
  if (minutes < 60) return `${minutes} min. geleden`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} u geleden`;
  if (hours < 48) return "gisteren";
  return new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "long", timeZone: "Europe/Brussels" }).format(created);
}
