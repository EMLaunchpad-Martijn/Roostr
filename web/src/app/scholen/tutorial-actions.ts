"use server";

import { getSession } from "@/lib/server/session";
import { markTutorial } from "@/lib/server/tutorial";

/** De rondleiding is afgerond of overgeslagen: daarna verschijnt ze niet meer vanzelf. */
export async function finishTutorial(skipped: boolean): Promise<{ ok: boolean }> {
  const session = await getSession();
  if (!session) return { ok: false };
  await markTutorial(session.user.id, skipped === true);
  return { ok: true };
}
