import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, desc, eq, isNull, lt } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { notification } from "@/db/schema";
import { clipText, NOTIFICATION_DAYS, safeHref, type NotificationKind } from "@/lib/notifications";
import { sendPush } from "./push";

/**
 * Zet een melding klaar voor deze collega's. Mislukt het, dan gaat de actie toch door: een melding is een
 * extraatje, de vervanging of het rooster zelf is al bewaard.
 */
export async function notify(organizationId: string, userIds: string[], input: { kind: NotificationKind; text: string; href: string }) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  try {
    const text = clipText(input.text);
    const href = safeHref(organizationId, input.href);
    await db.insert(notification).values(unique.map((userId) => ({ id: randomUUID(), organizationId, userId, kind: input.kind, text, href })));
    // Op de toestellen die pushberichten aanzetten, na het antwoord aan de gebruiker.
    after(() => sendPush(organizationId, unique, { text, href, kind: input.kind }).catch((e) => console.error("Pushberichten versturen lukte niet:", e)));
    // Oude meldingen opruimen, zodat de tabel niet blijft groeien.
    await db.delete(notification).where(and(eq(notification.organizationId, organizationId), lt(notification.createdAt, new Date(Date.now() - NOTIFICATION_DAYS * 86_400_000))));
  } catch (e) {
    console.error("Een melding klaarzetten lukte niet:", e);
  }
}

export async function listNotifications(organizationId: string, userId: string, limit = 50) {
  return db
    .select({ id: notification.id, kind: notification.kind, text: notification.text, href: notification.href, createdAt: notification.createdAt, readAt: notification.readAt })
    .from(notification)
    .where(and(eq(notification.organizationId, organizationId), eq(notification.userId, userId)))
    .orderBy(desc(notification.createdAt))
    .limit(limit);
}

export async function unreadCount(organizationId: string, userId: string): Promise<number> {
  const rows = await db
    .select({ n: count() })
    .from(notification)
    .where(and(eq(notification.organizationId, organizationId), eq(notification.userId, userId), isNull(notification.readAt)));
  return rows[0]?.n ?? 0;
}

export async function markAllRead(organizationId: string, userId: string) {
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(and(eq(notification.organizationId, organizationId), eq(notification.userId, userId), isNull(notification.readAt)));
}
