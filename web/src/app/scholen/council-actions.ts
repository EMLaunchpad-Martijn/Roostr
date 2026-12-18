"use server";

import { revalidatePath } from "next/cache";
import { cleanCouncilPlan } from "@/lib/councils";
import { authorize } from "@/lib/server/authorize";
import { storeCouncilPlan } from "@/lib/server/councils";
import { getSchoolData } from "@/lib/server/schools";
import type { ActionResult } from "./actions";

/** Bewaart het plan voor de klassenraden. Beheerder, roostermaker en directie plannen ze. */
export async function saveCouncilPlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen klassenraden plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanCouncilPlan(stored.data, input);
  if (!clean.ok) return clean;
  await storeCouncilPlan(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
