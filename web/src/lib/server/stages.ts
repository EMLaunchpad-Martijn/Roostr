import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stagePlan } from "@/db/schema";
import { emptyStagePlan, type StagePlan } from "@/lib/stages";

/** De stages en stagebezoeken van een school, of een leeg plan. */
export async function getStagePlan(organizationId: string): Promise<StagePlan> {
  const rows = await db.select({ placements: stagePlan.placements, visits: stagePlan.visits }).from(stagePlan).where(eq(stagePlan.organizationId, organizationId)).limit(1);
  return rows[0] ?? emptyStagePlan();
}

export async function storeStagePlan(organizationId: string, plan: StagePlan, userId: string) {
  await db
    .insert(stagePlan)
    .values({ organizationId, placements: plan.placements, visits: plan.visits, updatedBy: userId })
    .onConflictDoUpdate({
      target: stagePlan.organizationId,
      set: { placements: plan.placements, visits: plan.visits, updatedBy: userId, updatedAt: new Date() },
    });
}
