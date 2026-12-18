import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carePlan } from "@/db/schema";
import { classIdsOf, emptyCarePlan, type CarePlan } from "@/lib/care";

/** De begeleiding van leerlingen in een school, of een leeg plan. */
export async function getCarePlan(organizationId: string): Promise<CarePlan> {
  const rows = await db.select({ items: carePlan.items, slots: carePlan.slots }).from(carePlan).where(eq(carePlan.organizationId, organizationId)).limit(1);
  if (!rows[0]) return emptyCarePlan();
  // Wat bewaard werd toen er maar één klas per begeleiding kon, krijgt een lijst van klassen.
  return { ...rows[0], items: rows[0].items.map((i) => ({ ...i, classIds: classIdsOf(i) })) };
}

export async function storeCarePlan(organizationId: string, plan: CarePlan, userId: string) {
  await db
    .insert(carePlan)
    .values({ organizationId, items: plan.items, slots: plan.slots, updatedBy: userId })
    .onConflictDoUpdate({
      target: carePlan.organizationId,
      set: { items: plan.items, slots: plan.slots, updatedBy: userId, updatedAt: new Date() },
    });
}
