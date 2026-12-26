import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { parentEvening } from "@/db/schema";
import { emptyParentEvening, type ParentEvening } from "@/lib/parent-evening";

/** Het oudercontact van een school, of een leeg. */
export async function getParentEvening(organizationId: string): Promise<ParentEvening> {
  const rows = await db.select({ plan: parentEvening.plan }).from(parentEvening).where(eq(parentEvening.organizationId, organizationId)).limit(1);
  return rows[0]?.plan ?? emptyParentEvening();
}

export async function storeParentEvening(organizationId: string, plan: ParentEvening, userId: string) {
  await db
    .insert(parentEvening)
    .values({ organizationId, plan, updatedBy: userId })
    .onConflictDoUpdate({ target: parentEvening.organizationId, set: { plan, updatedBy: userId, updatedAt: new Date() } });
}
