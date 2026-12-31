import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { account, member, schoolSecurity, user } from "@/db/schema";
import { cleanPolicy, type TwoFactorPolicy } from "@/lib/two-factor";

export async function getTwoFactorPolicy(organizationId: string): Promise<TwoFactorPolicy> {
  const rows = await db.select({ twoFactor: schoolSecurity.twoFactor }).from(schoolSecurity).where(eq(schoolSecurity.organizationId, organizationId)).limit(1);
  return cleanPolicy(rows[0]?.twoFactor);
}

export async function storeTwoFactorPolicy(organizationId: string, policy: TwoFactorPolicy, userId: string) {
  if (policy === "geen") {
    await db.delete(schoolSecurity).where(eq(schoolSecurity.organizationId, organizationId));
    return;
  }
  await db
    .insert(schoolSecurity)
    .values({ organizationId, twoFactor: policy, updatedBy: userId })
    .onConflictDoUpdate({ target: schoolSecurity.organizationId, set: { twoFactor: policy, updatedBy: userId, updatedAt: new Date() } });
}

export type MemberTwoFactor = { userId: string; name: string; role: string; enabled: boolean; password: boolean };

/** Per lid van de school: staat tweestapsverificatie aan, en heeft het account een wachtwoord (anders Microsoft/Google)? */
export async function memberTwoFactor(organizationId: string): Promise<MemberTwoFactor[]> {
  const members = await db
    .select({ userId: member.userId, name: user.name, role: member.role, enabled: user.twoFactorEnabled })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, organizationId))
    .orderBy(user.name);
  if (members.length === 0) return [];
  const withPassword = await db
    .select({ userId: account.userId })
    .from(account)
    .where(and(inArray(account.userId, members.map((m) => m.userId)), eq(account.providerId, "credential")));
  const has = new Set(withPassword.map((a) => a.userId));
  return members.map((m) => ({ userId: m.userId, name: m.name, role: m.role, enabled: m.enabled === true, password: has.has(m.userId) }));
}
