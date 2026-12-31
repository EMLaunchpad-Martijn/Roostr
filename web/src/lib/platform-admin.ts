// Het admin center is voor wie heel Roostr beheert (niet de beheerder van één school). Wie dat is, staat in de
// omgevingsvariabele ROOSTR_ADMIN_EMAILS (adressen gescheiden door komma's), nooit in de code: de repo is openbaar.

/** De adressen uit ROOSTR_ADMIN_EMAILS, in kleine letters, zonder lege. */
export function adminEmails(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
}

/**
 * Mag dit account het admin center zien? Alleen een adres uit de lijst. Zodra Roostr mails verstuurt, moet dat adres
 * ook bevestigd zijn; zonder mail kan niemand een adres bevestigen (zet dan het adres van een bestaand account).
 */
export function isPlatformAdmin(
  user: { email: string; emailVerified: boolean } | null | undefined,
  value: string | undefined,
  requireVerified = true,
): boolean {
  if (!user || (requireVerified && !user.emailVerified)) return false;
  return adminEmails(value).includes(user.email.trim().toLowerCase());
}

/** Maandag 00:00 (lokale tijd van de server) van de week waarin `date` valt. */
export function weekStart(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return d;
}

export type WeekCount = { start: Date; count: number };

/** Hoeveel datums er in elk van de laatste `weeks` weken vallen (oudste eerst, de lopende week laatst). */
export function countPerWeek(dates: Date[], now: Date, weeks: number): WeekCount[] {
  const current = weekStart(now);
  const buckets: WeekCount[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(current);
    start.setDate(start.getDate() - 7 * i);
    buckets.push({ start, count: 0 });
  }
  const first = buckets[0].start.getTime();
  for (const date of dates) {
    if (date.getTime() < first) continue;
    const key = weekStart(date).getTime();
    const bucket = buckets.find((b) => b.start.getTime() === key);
    if (bucket) bucket.count++;
  }
  return buckets;
}

/** "3 dagen geleden", "vandaag", "nooit": voor de laatste activiteit van een school. */
export function sinceText(date: Date | null, now: Date): string {
  if (!date) return "nooit";
  const days = Math.floor((weekless(now) - weekless(date)) / 86_400_000);
  if (days <= 0) return "vandaag";
  if (days === 1) return "gisteren";
  if (days < 60) return `${days} dagen geleden`;
  return `${Math.floor(days / 30)} maanden geleden`;
}

const weekless = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
