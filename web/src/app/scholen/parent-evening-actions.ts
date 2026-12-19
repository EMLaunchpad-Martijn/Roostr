"use server";

import { revalidatePath } from "next/cache";
import { cleanParentEvening } from "@/lib/parent-evening";
import { authorize } from "@/lib/server/authorize";
import { storeParentEvening } from "@/lib/server/parent-evening";
import { getSchoolData } from "@/lib/server/schools";
import type { ActionResult } from "./actions";

/** Bewaart het oudercontact. Beheerder, roostermaker en directie plannen het. */
export async function saveParentEvening(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen oudercontact plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanParentEvening(stored.data, input);
  if (!clean.ok) return clean;
  await storeParentEvening(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
