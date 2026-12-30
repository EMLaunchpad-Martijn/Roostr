import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userTutorial } from "@/db/schema";

/** Rondde deze persoon de rondleiding al af, of sloeg die ze over? */
export async function tutorialDone(userId: string): Promise<boolean> {
  const rows = await db.select({ userId: userTutorial.userId }).from(userTutorial).where(eq(userTutorial.userId, userId)).limit(1);
  return rows.length > 0;
}

export async function markTutorial(userId: string, skipped: boolean) {
  await db
    .insert(userTutorial)
    .values({ userId, skipped })
    .onConflictDoUpdate({ target: userTutorial.userId, set: { skipped, doneAt: new Date() } });
}
