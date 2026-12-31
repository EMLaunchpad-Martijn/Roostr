import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schoolLogo } from "@/db/schema";
import { logoUrl, type ParsedLogo } from "@/lib/logo";

/** Het logo van een school als data-URL, of null als de school geen logo heeft. */
export async function getSchoolLogo(organizationId: string): Promise<string | null> {
  const rows = await db
    .select({ mime: schoolLogo.mime, base64: schoolLogo.base64 })
    .from(schoolLogo)
    .where(eq(schoolLogo.organizationId, organizationId))
    .limit(1);
  return logoUrl(rows[0]);
}

export async function storeSchoolLogo(organizationId: string, logo: ParsedLogo | null, userId: string) {
  if (!logo) {
    await db.delete(schoolLogo).where(eq(schoolLogo.organizationId, organizationId));
    return;
  }
  await db
    .insert(schoolLogo)
    .values({ organizationId, mime: logo.mime, base64: logo.base64, updatedBy: userId })
    .onConflictDoUpdate({
      target: schoolLogo.organizationId,
      set: { mime: logo.mime, base64: logo.base64, updatedBy: userId, updatedAt: new Date() },
    });
}
