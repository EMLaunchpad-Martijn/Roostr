import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { schoolPagesHidden } from "@/db/schema";
import { cleanHiddenPages, type SchoolPage } from "@/lib/quick-nav";

/** De onderdelen die deze school niet in de bovenbalk wil. Eén keer per verzoek (de bovenbalk staat op elke pagina). */
export const getHiddenPages = cache(async (organizationId: string): Promise<SchoolPage[]> => {
  const rows = await db.select({ hidden: schoolPagesHidden.hidden }).from(schoolPagesHidden).where(eq(schoolPagesHidden.organizationId, organizationId)).limit(1);
  return cleanHiddenPages(rows[0]?.hidden ?? []);
});

export async function storeHiddenPages(organizationId: string, hidden: SchoolPage[], userId: string) {
  if (hidden.length === 0) {
    await db.delete(schoolPagesHidden).where(eq(schoolPagesHidden.organizationId, organizationId));
    return;
  }
  await db
    .insert(schoolPagesHidden)
    .values({ organizationId, hidden, updatedBy: userId })
    .onConflictDoUpdate({ target: schoolPagesHidden.organizationId, set: { hidden, updatedBy: userId, updatedAt: new Date() } });
}
