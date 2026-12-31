/**
 * Een vast venster voor de limiet op aanmelden: hoogstens `max` verzoeken per `window` seconden, geteld vanaf het
 * eerste verzoek in het venster. De ingebouwde teller van Better Auth schuift het venster op bij elk toegelaten
 * verzoek en begint pas opnieuw na `window` seconden zonder verzoeken. Op een school waar elke minuut wel iemand
 * aanmeldt, raakt die teller nooit leeg: na 30 aanmeldingen kon niemand nog binnen.
 */
export type RateLimitRule = { window: number; max: number };
export type RateLimitDecision = { allowed: boolean; retryAfter: number | null };

const MAX_KEYS = 100_000;

export function fixedWindowLimiter(clock: () => number = Date.now) {
  const windows = new Map<string, { start: number; count: number; end: number }>();
  const prune = (now: number) => {
    for (const [key, w] of windows) if (now >= w.end) windows.delete(key);
    // Een aanval met heel veel verschillende adressen mag het geheugen niet vullen: de oudste gaan eerst weg.
    for (const key of windows.keys()) {
      if (windows.size <= MAX_KEYS) break;
      windows.delete(key);
    }
  };
  return {
    async consume(key: string, rule: RateLimitRule): Promise<RateLimitDecision> {
      const now = clock();
      if (windows.size > MAX_KEYS / 2) prune(now);
      const current = windows.get(key);
      if (!current || now >= current.end) {
        windows.set(key, { start: now, count: 1, end: now + rule.window * 1000 });
        return { allowed: true, retryAfter: null };
      }
      if (current.count >= rule.max) return { allowed: false, retryAfter: Math.max(1, Math.ceil((current.end - now) / 1000)) };
      current.count++;
      return { allowed: true, retryAfter: null };
    },
  };
}
