import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { member, scheduleComment, schoolData, user } from "@/db/schema";
import { can } from "@/lib/permissions";

/** Het verloop (opmerkingen en stappen van de goedkeuring) van deze roosterversies, oudste eerst. */
export async function listScheduleComments(organizationId: string, scheduleIds: string[]) {
  if (scheduleIds.length === 0) return [];
  return db
    .select({
      id: scheduleComment.id,
      scheduleId: scheduleComment.scheduleId,
      kind: scheduleComment.kind,
      body: scheduleComment.body,
      about: scheduleComment.about,
      createdAt: scheduleComment.createdAt,
      author: user.name,
    })
    .from(scheduleComment)
    .leftJoin(user, eq(user.id, scheduleComment.userId))
    .where(and(eq(scheduleComment.organizationId, organizationId), inArray(scheduleComment.scheduleId, scheduleIds)))
    .orderBy(scheduleComment.createdAt);
}

export async function requiresApproval(organizationId: string): Promise<boolean> {
  const rows = await db
    .select({ requireApproval: schoolData.requireApproval })
    .from(schoolData)
    .where(eq(schoolData.organizationId, organizationId))
    .limit(1);
  return rows[0]?.requireApproval ?? false;
}

/** Leden van de school met hun naam en e-mailadres, gefilterd op wat hun rol mag. */
export async function membersWho(organizationId: string, allowed: (role: string) => boolean) {
  const rows = await db
    .select({ userId: user.id, name: user.name, email: user.email, role: member.role })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, organizationId));
  return rows.filter((r) => allowed(r.role));
}

/** Wie een rooster mag goedkeuren: directie en beheerders. */
export const listApprovers = (organizationId: string) =>
  membersWho(organizationId, (role) => can(role, "rooster", "goedkeuren"));

/** Wie alleen het gepubliceerde rooster ziet: de leerkrachten. */
export const listReaders = (organizationId: string) =>
  membersWho(organizationId, (role) => !can(role, "rooster", "berekenen") && !can(role, "rooster", "publiceren"));
