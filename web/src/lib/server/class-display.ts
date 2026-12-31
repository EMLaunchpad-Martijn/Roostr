import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { classDisplay, organization, schoolData } from "@/db/schema";
import type { PictoChoices } from "@/lib/pictos";

/** De pictogrammen en de link voor het digibord van een school. */
export async function getClassDisplay(organizationId: string): Promise<{ pictos: PictoChoices; screenToken: string | null }> {
  const rows = await db
    .select({ pictos: classDisplay.pictos, screenToken: classDisplay.screenToken })
    .from(classDisplay)
    .where(eq(classDisplay.organizationId, organizationId))
    .limit(1);
  return rows[0] ?? { pictos: {}, screenToken: null };
}

export async function storePictos(organizationId: string, pictos: PictoChoices, userId: string) {
  await db
    .insert(classDisplay)
    .values({ organizationId, pictos, updatedBy: userId })
    .onConflictDoUpdate({ target: classDisplay.organizationId, set: { pictos, updatedBy: userId, updatedAt: new Date() } });
}

export async function setClassScreenToken(organizationId: string, token: string | null, userId: string) {
  await db
    .insert(classDisplay)
    .values({ organizationId, screenToken: token, updatedBy: userId })
    .onConflictDoUpdate({ target: classDisplay.organizationId, set: { screenToken: token, updatedBy: userId, updatedAt: new Date() } });
}

/** De school achter de geheime link voor het digibord, of null. */
export async function findClassScreen(token: string) {
  const rows = await db
    .select({ organizationId: classDisplay.organizationId, schoolName: organization.name, data: schoolData.data, pictos: classDisplay.pictos })
    .from(classDisplay)
    .innerJoin(organization, eq(organization.id, classDisplay.organizationId))
    .innerJoin(schoolData, eq(schoolData.organizationId, classDisplay.organizationId))
    .where(eq(classDisplay.screenToken, token))
    .limit(1);
  return rows[0] ?? null;
}
