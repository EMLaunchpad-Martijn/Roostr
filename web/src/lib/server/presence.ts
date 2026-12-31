import "server-only";
import { and, eq, gt, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { dataPresence, schoolData, user } from "@/db/schema";

// Zo lang na het laatste teken van leven geldt iemand nog als bezig met de gegevens.
export const PRESENCE_MS = 60_000;

/** Zegt dat deze gebruiker nu (niet-bewaarde) wijzigingen heeft, of niet meer. */
export async function setEditing(organizationId: string, userId: string, editing: boolean): Promise<void> {
  if (!editing) {
    await db.delete(dataPresence).where(and(eq(dataPresence.organizationId, organizationId), eq(dataPresence.userId, userId)));
    return;
  }
  const now = new Date();
  await db
    .insert(dataPresence)
    .values({ organizationId, userId, seenAt: now })
    .onConflictDoUpdate({ target: [dataPresence.organizationId, dataPresence.userId], set: { seenAt: now } });
  // Opruimen: wie al lang niets meer liet horen.
  await db.delete(dataPresence).where(and(eq(dataPresence.organizationId, organizationId), lt(dataPresence.seenAt, new Date(now.getTime() - 10 * PRESENCE_MS))));
}

/** De namen van de collega's die nu ook aan de gegevens werken (zonder jezelf). */
export async function otherEditors(organizationId: string, userId: string): Promise<string[]> {
  const rows = await db
    .select({ name: user.name })
    .from(dataPresence)
    .innerJoin(user, eq(user.id, dataPresence.userId))
    .where(and(eq(dataPresence.organizationId, organizationId), ne(dataPresence.userId, userId), gt(dataPresence.seenAt, new Date(Date.now() - PRESENCE_MS))));
  return rows.map((r) => r.name).sort((a, b) => a.localeCompare(b, "nl"));
}

/** De huidige versie van de gegevens, wanneer en door wie ze bewaard werd. */
export async function dataStatus(organizationId: string): Promise<{ version: number; at: string; by: string | null; byId: string | null } | null> {
  const rows = await db
    .select({ version: schoolData.version, at: schoolData.updatedAt, byId: schoolData.updatedBy, by: user.name })
    .from(schoolData)
    .leftJoin(user, eq(user.id, schoolData.updatedBy))
    .where(eq(schoolData.organizationId, organizationId))
    .limit(1);
  const r = rows[0];
  return r ? { version: r.version, at: r.at.toISOString(), by: r.by ?? null, byId: r.byId ?? null } : null;
}
