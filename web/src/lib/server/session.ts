import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { member, organization, schoolSecurity, user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { cleanPolicy, twoFactorRequiredFor } from "@/lib/two-factor";
import { hasPassword } from "./account";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** Geeft de sessie terug, of stuurt naar de aanmeldpagina. */
export async function requireSession(next: string) {
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(next)}`);
  return session;
}

/**
 * Het lidmaatschap van de huidige gebruiker in een school, of null.
 * Vraagt de school tweestapsverificatie voor deze rol en staat die nog niet aan (bij een account met wachtwoord),
 * dan gaat het eerst naar Mijn account. Alleen het agenda-abonnement (geheime link, geen aanmelding) slaat dat over.
 */
export async function getMembership(organizationId: string, userId: string, options: { twoFactor?: "afdwingen" | "overslaan" } = {}) {
  const rows = await db
    .select({
      role: member.role,
      memberId: member.id,
      schoolName: organization.name,
      policy: schoolSecurity.twoFactor,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .innerJoin(user, eq(user.id, member.userId))
    .leftJoin(schoolSecurity, eq(schoolSecurity.organizationId, member.organizationId))
    .where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (
    options.twoFactor !== "overslaan" &&
    !row.twoFactorEnabled &&
    twoFactorRequiredFor(cleanPolicy(row.policy), row.role) &&
    (await hasPassword(userId))
  ) {
    redirect(`/account?tweestaps=${encodeURIComponent(organizationId)}`);
  }
  return { role: row.role, memberId: row.memberId, schoolName: row.schoolName };
}
