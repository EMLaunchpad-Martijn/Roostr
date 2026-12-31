import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { classDisplay, organization, publicTimetable, schoolData } from "@/db/schema";

/** De geheime link voor ouders en leerlingen van een school, of null als die uit staat. */
export async function getPublicTimetable(organizationId: string): Promise<{ token: string; showTeachers: boolean } | null> {
  const rows = await db
    .select({ token: publicTimetable.token, showTeachers: publicTimetable.showTeachers })
    .from(publicTimetable)
    .where(eq(publicTimetable.organizationId, organizationId))
    .limit(1);
  return rows[0] ?? null;
}

/** Zet een (nieuwe) link, of haalt ze weg met null. Een nieuwe link houdt de keuze voor de namen van leerkrachten. */
export async function setPublicTimetableToken(organizationId: string, token: string | null, userId: string) {
  if (!token) {
    await db.delete(publicTimetable).where(eq(publicTimetable.organizationId, organizationId));
    return;
  }
  await db
    .insert(publicTimetable)
    .values({ organizationId, token, updatedBy: userId })
    .onConflictDoUpdate({ target: publicTimetable.organizationId, set: { token, updatedBy: userId, updatedAt: new Date() } });
}

export async function setPublicTimetableTeachers(organizationId: string, showTeachers: boolean, userId: string) {
  await db
    .update(publicTimetable)
    .set({ showTeachers, updatedBy: userId, updatedAt: new Date() })
    .where(eq(publicTimetable.organizationId, organizationId));
}

/** De school achter de geheime link voor ouders en leerlingen, met de pictogrammen van de dagplanning. */
export async function findPublicTimetable(token: string) {
  const rows = await db
    .select({
      organizationId: publicTimetable.organizationId,
      showTeachers: publicTimetable.showTeachers,
      schoolName: organization.name,
      data: schoolData.data,
      pictos: classDisplay.pictos,
    })
    .from(publicTimetable)
    .innerJoin(organization, eq(organization.id, publicTimetable.organizationId))
    .innerJoin(schoolData, eq(schoolData.organizationId, publicTimetable.organizationId))
    .leftJoin(classDisplay, eq(classDisplay.organizationId, publicTimetable.organizationId))
    .where(eq(publicTimetable.token, token))
    .limit(1);
  return rows[0] ?? null;
}
