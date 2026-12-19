import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { organization, schoolData, wishLink } from "@/db/schema";

/** De wenslinks van een school: welke leerkracht er een heeft. */
export async function listWishLinks(organizationId: string): Promise<{ teacherId: string; token: string }[]> {
  return db.select({ teacherId: wishLink.teacherId, token: wishLink.token }).from(wishLink).where(eq(wishLink.organizationId, organizationId));
}

/** Een (nieuwe) link voor deze leerkracht; een oude link werkt daarna niet meer. */
export async function setWishLink(organizationId: string, teacherId: string, token: string, userId: string) {
  await db
    .insert(wishLink)
    .values({ token, organizationId, teacherId, createdBy: userId })
    .onConflictDoUpdate({ target: [wishLink.organizationId, wishLink.teacherId], set: { token, createdBy: userId, createdAt: new Date() } });
}

export async function deleteWishLink(organizationId: string, teacherId: string) {
  await db.delete(wishLink).where(and(eq(wishLink.organizationId, organizationId), eq(wishLink.teacherId, teacherId)));
}

/** De school en leerkracht achter een wenslink, met de gegevens en de periode voor wensen. */
export async function findWishLink(token: string) {
  const rows = await db
    .select({
      organizationId: wishLink.organizationId,
      teacherId: wishLink.teacherId,
      schoolName: organization.name,
      data: schoolData.data,
      wishFrom: schoolData.wishFrom,
      wishUntil: schoolData.wishUntil,
    })
    .from(wishLink)
    .innerJoin(organization, eq(organization.id, wishLink.organizationId))
    .innerJoin(schoolData, eq(schoolData.organizationId, wishLink.organizationId))
    .where(eq(wishLink.token, token))
    .limit(1);
  return rows[0] ?? null;
}
