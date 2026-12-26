import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { councilPlan } from "@/db/schema";
import { emptyCouncilPlan, type CouncilPlan } from "@/lib/councils";

/** Het plan voor de klassenraden van een school, of een leeg. */
export async function getCouncilPlan(organizationId: string): Promise<CouncilPlan> {
  const rows = await db.select({ plan: councilPlan.plan }).from(councilPlan).where(eq(councilPlan.organizationId, organizationId)).limit(1);
  return rows[0]?.plan ?? emptyCouncilPlan();
}

export async function storeCouncilPlan(organizationId: string, plan: CouncilPlan, userId: string) {
  await db
    .insert(councilPlan)
    .values({ organizationId, plan, updatedBy: userId })
    .onConflictDoUpdate({ target: councilPlan.organizationId, set: { plan, updatedBy: userId, updatedAt: new Date() } });
}
