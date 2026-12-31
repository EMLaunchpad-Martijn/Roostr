import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { teacherLink, user, wishRequest } from "@/db/schema";

/** De leerkracht uit de roostergegevens die bij dit lid hoort, of null. */
export async function getTeacherLink(organizationId: string, userId: string): Promise<string | null> {
  const rows = await db
    .select({ teacherId: teacherLink.teacherId })
    .from(teacherLink)
    .where(and(eq(teacherLink.organizationId, organizationId), eq(teacherLink.userId, userId)))
    .limit(1);
  return rows[0]?.teacherId ?? null;
}

export async function listTeacherLinks(organizationId: string) {
  return db
    .select({ userId: teacherLink.userId, teacherId: teacherLink.teacherId })
    .from(teacherLink)
    .where(eq(teacherLink.organizationId, organizationId));
}

/** Wensen die nog op een beslissing van de roostermaker wachten, oudste eerst. */
export async function listOpenWishRequests(organizationId: string) {
  return db
    .select({
      id: wishRequest.id,
      teacherId: wishRequest.teacherId,
      unavailable: wishRequest.unavailable,
      wishes: wishRequest.wishes,
      note: wishRequest.note,
      createdAt: wishRequest.createdAt,
      sentBy: user.name,
    })
    .from(wishRequest)
    .leftJoin(user, eq(user.id, wishRequest.userId))
    .where(and(eq(wishRequest.organizationId, organizationId), eq(wishRequest.status, "nieuw")))
    .orderBy(wishRequest.createdAt);
}

/** Wat deze leerkracht het laatst doorgaf, met wat ermee gebeurd is. */
export async function latestWishRequest(organizationId: string, teacherId: string) {
  const rows = await db
    .select()
    .from(wishRequest)
    .where(and(eq(wishRequest.organizationId, organizationId), eq(wishRequest.teacherId, teacherId)))
    .orderBy(desc(wishRequest.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

/** De leerkrachten met een gekoppeld account, met wie dat account is. */
export async function listLinkedTeachers(organizationId: string) {
  return db
    .select({ userId: teacherLink.userId, teacherId: teacherLink.teacherId, userName: user.name, email: user.email })
    .from(teacherLink)
    .innerJoin(user, eq(user.id, teacherLink.userId))
    .where(eq(teacherLink.organizationId, organizationId));
}

/** Wanneer elke leerkracht iets doorgaf, om te tellen wie in de periode al klaar is. */
export async function listWishRequestDates(organizationId: string) {
  return db
    .select({ teacherId: wishRequest.teacherId, createdAt: wishRequest.createdAt })
    .from(wishRequest)
    .where(eq(wishRequest.organizationId, organizationId));
}

/** Het agenda-abonnement achter een geheime link: welke leerkracht van welke school, of null. */
export async function findFeedLink(token: string) {
  const rows = await db
    .select({ organizationId: teacherLink.organizationId, userId: teacherLink.userId, teacherId: teacherLink.teacherId })
    .from(teacherLink)
    .where(eq(teacherLink.calendarToken, token))
    .limit(1);
  return rows[0] ?? null;
}

/** De sleutel van het eigen agenda-abonnement, of null. */
export async function getFeedToken(organizationId: string, userId: string): Promise<string | null> {
  const rows = await db
    .select({ token: teacherLink.calendarToken })
    .from(teacherLink)
    .where(and(eq(teacherLink.organizationId, organizationId), eq(teacherLink.userId, userId)))
    .limit(1);
  return rows[0]?.token ?? null;
}

/** Zet de sleutel van het eigen agenda-abonnement; false als dit account niet aan een leerkracht gekoppeld is. */
export async function setFeedToken(organizationId: string, userId: string, token: string | null): Promise<boolean> {
  const rows = await db
    .update(teacherLink)
    .set({ calendarToken: token })
    .where(and(eq(teacherLink.organizationId, organizationId), eq(teacherLink.userId, userId)))
    .returning({ userId: teacherLink.userId });
  return rows.length > 0;
}
