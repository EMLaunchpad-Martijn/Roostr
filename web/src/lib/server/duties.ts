import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { dutyPlan } from "@/db/schema";
import { emptyPlan, type DutyPlan } from "@/lib/duties";

/** Het toezichtrooster van een school, of een leeg. */
export async function getDutyPlan(organizationId: string): Promise<DutyPlan> {
  const rows = await db
    .select({ posts: dutyPlan.posts, assignments: dutyPlan.assignments, covers: dutyPlan.covers })
    .from(dutyPlan)
    .where(eq(dutyPlan.organizationId, organizationId))
    .limit(1);
  if (!rows[0]) return emptyPlan();
  const { covers, ...rest } = rows[0];
  return covers.length ? { ...rest, covers } : rest;
}

export async function storeDutyPlan(organizationId: string, plan: DutyPlan, userId: string) {
  await db
    .insert(dutyPlan)
    .values({ organizationId, posts: plan.posts, assignments: plan.assignments, covers: plan.covers ?? [], updatedBy: userId })
    .onConflictDoUpdate({
      target: dutyPlan.organizationId,
      set: { posts: plan.posts, assignments: plan.assignments, covers: plan.covers ?? [], updatedBy: userId, updatedAt: new Date() },
    });
}
