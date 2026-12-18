// Pushberichten: een melding van Roostr verschijnt op het toestel van de leerkracht, ook als Roostr niet
// open staat. De browser kiest de pushdienst (Google, Mozilla, Apple, Microsoft); Roostr stuurt alleen
// versleuteld naar het adres dat de browser gaf. De dienst kan de tekst niet lezen.

export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Wat de service worker toont: kort, zonder iets dat niet ook in de melding in Roostr staat. */
export type PushPayload = { title: string; body: string; url: string; tag: string };

// De pushdiensten van de browsers. Een ander adres weigert Roostr: anders kan iemand de server laten
// posten naar een adres naar keuze.
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "push.apple.com",
  "notify.windows.com",
];

/** Mag Roostr naar dit adres een pushbericht sturen? `allowLocal` is alleen voor de browsertests. */
export function pushEndpointAllowed(endpoint: string, allowLocal = false): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (allowLocal && url.protocol === "http:" && url.hostname === "127.0.0.1") return true;
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

const base64url = /^[A-Za-z0-9_-]+={0,2}$/;

/** Nakijken wat de browser doorgaf; alleen de velden die nodig zijn, met redelijke lengtes. */
export function cleanPushSubscription(input: unknown, allowLocal = false): { ok: true; value: PushSubscriptionInput } | { ok: false; error: string } {
  const raw = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = typeof raw.endpoint === "string" ? raw.endpoint.trim() : "";
  const p256dh = typeof raw.keys?.p256dh === "string" ? raw.keys.p256dh.trim() : "";
  const auth = typeof raw.keys?.auth === "string" ? raw.keys.auth.trim() : "";
  if (!endpoint || endpoint.length > 1000 || !pushEndpointAllowed(endpoint, allowLocal)) return { ok: false, error: "Dit toestel gaf een onbekend adres voor pushberichten." };
  // Een publieke sleutel op P-256 is 65 bytes (87 tekens), het geheim 16 bytes (22 tekens).
  if (!base64url.test(p256dh) || p256dh.length < 80 || p256dh.length > 100) return { ok: false, error: "De sleutel van dit toestel klopt niet." };
  if (!base64url.test(auth) || auth.length < 16 || auth.length > 40) return { ok: false, error: "De sleutel van dit toestel klopt niet." };
  return { ok: true, value: { endpoint, keys: { p256dh, auth } } };
}

/** Het bericht voor een melding: de naam van de school als titel, de tekst van de melding, en de link. */
export function pushPayload(input: { schoolName: string; text: string; href: string }): PushPayload {
  return { title: `Roostr · ${input.schoolName}`.slice(0, 80), body: input.text.slice(0, 300), url: input.href, tag: input.href };
}

/** Een abonnement dat de pushdienst niet meer kent (het toestel zette het uit): weghalen. */
export const pushGone = (status: number) => status === 404 || status === 410;
