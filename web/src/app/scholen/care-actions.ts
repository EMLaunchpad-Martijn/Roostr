"use server";

import { revalidatePath } from "next/cache";
import { cleanCarePlan } from "@/lib/care";
import { authorize } from "@/lib/server/authorize";
import { storeCarePlan } from "@/lib/server/care";
import { getSchoolData } from "@/lib/server/schools";
import type { ActionResult } from "./actions";

/** Bewaart de begeleiding van leerlingen. Wie de gegevens mag bewerken (beheerder, roostermaker), plant ze. */
export async function saveCarePlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag in deze school geen begeleiding plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanCarePlan(stored.data, input);
  if (!clean.ok) return clean;
  await storeCarePlan(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
