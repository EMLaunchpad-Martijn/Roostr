import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organization, schoolData } from "@/db/schema";

/** De school achter de geheime link van het scherm, of null. */
export async function findScreenSchool(token: string) {
  const rows = await db
    .select({ organizationId: schoolData.organizationId, schoolName: organization.name, data: schoolData.data })
    .from(schoolData)
    .innerJoin(organization, eq(organization.id, schoolData.organizationId))
    .where(eq(schoolData.screenToken, token))
    .limit(1);
  return rows[0] ?? null;
}

export async function setScreenToken(organizationId: string, token: string | null) {
  await db.update(schoolData).set({ screenToken: token }).where(eq(schoolData.organizationId, organizationId));
}
