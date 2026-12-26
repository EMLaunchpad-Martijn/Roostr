import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { appSetting, notificationPreference, pushSubscription } from "@/db/schema";
import { cleanPreference, pushWanted, type NotificationKind, type NotificationPreference } from "@/lib/notifications";
import { pushGone, pushPayload, type PushSubscriptionInput } from "@/lib/push";

const VAPID_KEY = "vapid";

/** Alleen in de browsertests: een pushdienst op 127.0.0.1 nabootsen. */
export const allowLocalPush = () => process.env.ROOSTR_PUSH_ALLOW_LOCAL === "1";

/**
 * De sleutels waarmee Roostr zich bij de pushdiensten bekendmaakt. Uit de omgeving als die er zijn,
 * anders één keer gemaakt en in de database bewaard: zo werkt het zonder extra instellingen.
 */
export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const fromEnv = { publicKey: process.env.ROOSTR_VAPID_PUBLIC_KEY ?? "", privateKey: process.env.ROOSTR_VAPID_PRIVATE_KEY ?? "" };
  if (fromEnv.publicKey && fromEnv.privateKey) return fromEnv;
  const stored = await db.select({ value: appSetting.value }).from(appSetting).where(eq(appSetting.key, VAPID_KEY)).limit(1);
  if (stored[0]) return JSON.parse(stored[0].value);
  const fresh = generateVAPIDKeys();
  // Twee servers tegelijk: wie eerst schrijft, wint; de ander leest daarna die sleutels.
  await db.insert(appSetting).values({ key: VAPID_KEY, value: JSON.stringify(fresh) }).onConflictDoNothing();
  const again = await db.select({ value: appSetting.value }).from(appSetting).where(eq(appSetting.key, VAPID_KEY)).limit(1);
  return JSON.parse(again[0].value);
}

export async function savePushSubscription(userId: string, sub: PushSubscriptionInput) {
  await db
    .insert(pushSubscription)
    .values({ id: randomUUID(), userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth })
    .onConflictDoUpdate({ target: pushSubscription.endpoint, set: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
}

/** Haalt een toestel weg, alleen als het van deze gebruiker is. */
export async function removePushSubscription(userId: string, endpoint: string) {
  const rows = await db.select({ id: pushSubscription.id, userId: pushSubscription.userId }).from(pushSubscription).where(eq(pushSubscription.endpoint, endpoint));
  const mine = rows.filter((r) => r.userId === userId).map((r) => r.id);
  if (mine.length > 0) await db.delete(pushSubscription).where(inArray(pushSubscription.id, mine));
}

export async function hasPushSubscription(userId: string, endpoint: string): Promise<boolean> {
  const rows = await db.select({ userId: pushSubscription.userId }).from(pushSubscription).where(eq(pushSubscription.endpoint, endpoint)).limit(1);
  return rows[0]?.userId === userId;
}

/**
 * Stuurt een melding als pushbericht naar elk toestel van deze gebruikers. Een toestel dat de dienst niet
 * meer kent, verdwijnt. Mislukt het, dan blijft de melding gewoon in Roostr staan.
 */
export async function sendPush(organizationId: string, userIds: string[], input: { text: string; href: string; kind?: NotificationKind }) {
  if (userIds.length === 0) return;
  // Wie deze soort uitzette of stille uren heeft, krijgt geen pushbericht; de melding staat wel in Roostr.
  const prefs = input.kind ? await preferencesOf(organizationId, userIds) : new Map<string, NotificationPreference>();
  const now = new Date();
  const wanted = userIds.filter((u) => pushWanted(prefs.get(u), input.kind, now));
  if (wanted.length === 0) return;
  const subs = await db.select().from(pushSubscription).where(inArray(pushSubscription.userId, wanted));
  if (subs.length === 0) return;
  const org = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, organizationId)).limit(1);
  const keys = await vapidKeys();
  // Hoe een pushdienst de beheerder van Roostr bereikt: een eigen adres, anders de site zelf.
  const site = process.env.BETTER_AUTH_URL ?? "";
  const subject = process.env.ROOSTR_PUSH_CONTACT ? `mailto:${process.env.ROOSTR_PUSH_CONTACT}` : site.startsWith("https://") ? site : "mailto:roostr@example.com";
  const body = JSON.stringify(pushPayload({ schoolName: org[0]?.name ?? "Roostr", text: input.text, href: input.href }));
  await Promise.all(
    subs.map(async (s) => {
      try {
        const details = generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
          vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
          TTL: 12 * 3600,
          urgency: "normal",
        });
        const res = await fetch(details.endpoint, {
          method: details.method,
          headers: details.headers as Record<string, string>,
          body: details.body as unknown as BodyInit,
          signal: AbortSignal.timeout(10_000),
        });
        if (pushGone(res.status)) await db.delete(pushSubscription).where(eq(pushSubscription.id, s.id));
        else if (!res.ok) console.error(`Een pushbericht versturen lukte niet (${res.status}).`);
      } catch (e) {
        console.error("Een pushbericht versturen lukte niet:", e);
      }
    }),
  );
}

async function preferencesOf(organizationId: string, userIds: string[]): Promise<Map<string, NotificationPreference>> {
  const rows = await db
    .select({ userId: notificationPreference.userId, pushOff: notificationPreference.pushOff, quiet: notificationPreference.quiet })
    .from(notificationPreference)
    .where(and(eq(notificationPreference.organizationId, organizationId), inArray(notificationPreference.userId, userIds)));
  const out = new Map<string, NotificationPreference>();
  for (const r of rows) {
    const clean = cleanPreference({ pushOff: r.pushOff, quiet: r.quiet });
    if (clean) out.set(r.userId, clean);
  }
  return out;
}

export async function getNotificationPreference(organizationId: string, userId: string): Promise<NotificationPreference> {
  return (await preferencesOf(organizationId, [userId])).get(userId) ?? { pushOff: [], quiet: false };
}

export async function saveNotificationPreference(organizationId: string, userId: string, pref: NotificationPreference) {
  await db
    .insert(notificationPreference)
    .values({ organizationId, userId, pushOff: pref.pushOff, quiet: pref.quiet })
    .onConflictDoUpdate({
      target: [notificationPreference.organizationId, notificationPreference.userId],
      set: { pushOff: pref.pushOff, quiet: pref.quiet, updatedAt: new Date() },
    });
}
