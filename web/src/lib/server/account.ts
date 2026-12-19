import "server-only";
import { and, desc, eq, gt, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { account, member, organization, session } from "@/db/schema";
import type { ExitMembership } from "@/lib/account";
import { isAdmin } from "@/lib/permissions";

/** Elke school waar deze gebruiker lid is, met wie er nog meer aan meewerkt. */
export async function listExitMemberships(userId: string): Promise<ExitMembership[]> {
  const mine = await db
    .select({ schoolId: organization.id, schoolName: organization.name, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(organization.name);
  if (mine.length === 0) return [];
  const all = await db
    .select({ schoolId: member.organizationId, userId: member.userId, role: member.role })
    .from(member)
    .where(inArray(member.organizationId, mine.map((m) => m.schoolId)));
  return mine.map((m) => {
    const others = all.filter((o) => o.schoolId === m.schoolId && o.userId !== userId);
    return {
      schoolId: m.schoolId,
      schoolName: m.schoolName,
      admin: isAdmin(m.role),
      otherMembers: others.length,
      otherAdmins: others.filter((o) => isAdmin(o.role)).length,
    };
  });
}

/** Verwijdert scholen met alles wat erbij hoort (gegevens, roosters, opmerkingen, uitnodigingen, leden). */
export async function deleteSchools(ids: string[]) {
  if (ids.length > 0) await db.delete(organization).where(inArray(organization.id, ids));
}

/** Heeft dit account een wachtwoord (en dus niet alleen een aanmelding via Microsoft of Google)? */
export async function hasPassword(userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .limit(1);
  return rows.length > 0;
}

export type SessionRow = { id: string; userAgent: string | null; createdAt: Date };

/** De aanmeldingen van deze gebruiker die nog geldig zijn, de nieuwste eerst. Zonder token of IP-adres. */
export async function listOwnSessions(userId: string): Promise<SessionRow[]> {
  return db
    .select({ id: session.id, userAgent: session.userAgent, createdAt: session.createdAt })
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())))
    .orderBy(desc(session.createdAt));
}

/** Meldt één andere aanmelding van deze gebruiker af (nooit die van een ander, nooit de huidige). */
export async function deleteOwnSession(userId: string, sessionId: string, currentId: string): Promise<boolean> {
  if (sessionId === currentId) return false;
  const removed = await db
    .delete(session)
    .where(and(eq(session.id, sessionId), eq(session.userId, userId), ne(session.id, currentId)))
    .returning({ id: session.id });
  return removed.length > 0;
}
