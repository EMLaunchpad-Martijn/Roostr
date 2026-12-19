"use server";

import { revalidatePath } from "next/cache";
import { cleanActivityPlan } from "@/lib/activities";
import { storeActivityPlan } from "@/lib/server/activities";
import { authorize } from "@/lib/server/authorize";
import { getSchoolData } from "@/lib/server/schools";
import type { ActionResult } from "./actions";

/** Bewaart de activiteiten (uitstappen, sportdag). Beheerder, roostermaker en directie plannen ze. */
export async function saveActivityPlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen activiteiten plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanActivityPlan(stored.data, input);
  if (!clean.ok) return clean;
  await storeActivityPlan(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
