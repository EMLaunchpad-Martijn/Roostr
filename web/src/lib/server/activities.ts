import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { activityPlan } from "@/db/schema";
import { emptyActivityPlan, pruneActivityPlan, withActivities, type ActivityPlan } from "@/lib/activities";
import { getSchoolData } from "./schools";

/** De activiteiten (uitstappen, sportdag) van een school, of geen. */
export async function getActivityPlan(organizationId: string): Promise<ActivityPlan> {
  const rows = await db.select({ plan: activityPlan.plan }).from(activityPlan).where(eq(activityPlan.organizationId, organizationId)).limit(1);
  return rows[0]?.plan ?? emptyActivityPlan();
}

export async function storeActivityPlan(organizationId: string, plan: ActivityPlan, userId: string) {
  await db
    .insert(activityPlan)
    .values({ organizationId, plan, updatedBy: userId })
    .onConflictDoUpdate({ target: activityPlan.organizationId, set: { plan, updatedBy: userId, updatedAt: new Date() } });
}

/**
 * De schoolgegevens voor de dagelijkse werking (vervangingen, Mijn dag, scherm, lokalen): met de
 * activiteiten als vrije periodes voor de klassen die meegaan. Nooit zo terug bewaren bij de gegevens.
 */
export async function getDailySchoolData(organizationId: string) {
  const stored = await getSchoolData(organizationId);
  if (!stored) return null;
  const plan = pruneActivityPlan(stored.data, await getActivityPlan(organizationId));
  return { ...stored, data: withActivities(stored.data, plan), activities: plan };
}
