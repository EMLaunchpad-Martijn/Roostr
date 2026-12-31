import "server-only";
import { and, desc, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { schoolData, schoolDataHistory, user } from "@/db/schema";
import { HISTORY_KEEP } from "@/lib/data-history";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Bewaart de versie `version` van de gegevens (zoals ze nu in de database staan) bij de vorige
 * versies, binnen de transactie van het bewaren. Geeft false als die versie er niet (meer) staat.
 */
export async function archiveVersion(tx: Tx, organizationId: string, version: number): Promise<boolean> {
  const rows = await tx
    .select({ data: schoolData.data, updatedAt: schoolData.updatedAt, updatedBy: schoolData.updatedBy })
    .from(schoolData)
    .where(and(eq(schoolData.organizationId, organizationId), eq(schoolData.version, version)))
    .limit(1);
  const current = rows[0];
  if (!current) return false;
  await tx
    .insert(schoolDataHistory)
    .values({ organizationId, version, data: current.data, updatedAt: current.updatedAt, updatedBy: current.updatedBy })
    .onConflictDoNothing();
  // Alleen de laatste versies blijven.
  const keep = await tx
    .select({ version: schoolDataHistory.version })
    .from(schoolDataHistory)
    .where(eq(schoolDataHistory.organizationId, organizationId))
    .orderBy(desc(schoolDataHistory.version))
    .offset(HISTORY_KEEP - 1)
    .limit(1);
  if (keep[0]) await tx.delete(schoolDataHistory).where(and(eq(schoolDataHistory.organizationId, organizationId), lt(schoolDataHistory.version, keep[0].version)));
  return true;
}

/** De vorige versies van een school, nieuwste eerst, met wie ze maakte. */
export async function listDataHistory(organizationId: string) {
  return db
    .select({ version: schoolDataHistory.version, data: schoolDataHistory.data, updatedAt: schoolDataHistory.updatedAt, by: user.name })
    .from(schoolDataHistory)
    .leftJoin(user, eq(user.id, schoolDataHistory.updatedBy))
    .where(eq(schoolDataHistory.organizationId, organizationId))
    .orderBy(desc(schoolDataHistory.version));
}

export async function getDataVersion(organizationId: string, version: number) {
  const rows = await db
    .select({ data: schoolDataHistory.data })
    .from(schoolDataHistory)
    .where(and(eq(schoolDataHistory.organizationId, organizationId), eq(schoolDataHistory.version, version)))
    .limit(1);
  return rows[0]?.data ?? null;
}

/** De naam van wie iets bewaarde, of null. */
export async function userName(id: string | null) {
  if (!id) return null;
  const rows = await db.select({ name: user.name }).from(user).where(eq(user.id, id)).limit(1);
  return rows[0]?.name ?? null;
}
