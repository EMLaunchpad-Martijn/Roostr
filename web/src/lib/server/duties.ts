import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { dutyPlan } from "@/db/schema";
import { emptyPlan, type DutyPlan } from "@/lib/duties";

/** Het toezichtrooster van een school, of een leeg. */
export async function getDutyPlan(organizationId: string): Promise<DutyPlan> {
  const rows = await db
    .select({ posts: dutyPlan.posts, assignments: dutyPlan.assignments })
    .from(dutyPlan)
    .where(eq(dutyPlan.organizationId, organizationId))
    .limit(1);
  return rows[0] ?? emptyPlan();
}

export async function storeDutyPlan(organizationId: string, plan: DutyPlan, userId: string) {
  await db
    .insert(dutyPlan)
    .values({ organizationId, posts: plan.posts, assignments: plan.assignments, updatedBy: userId })
    .onConflictDoUpdate({
      target: dutyPlan.organizationId,
      set: { posts: plan.posts, assignments: plan.assignments, updatedBy: userId, updatedAt: new Date() },
    });
}
