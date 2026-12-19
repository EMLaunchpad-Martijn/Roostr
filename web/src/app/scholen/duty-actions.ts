"use server";

import { revalidatePath } from "next/cache";
import { cleanDutyPlan } from "@/lib/duties";
import { authorize } from "@/lib/server/authorize";
import { storeDutyPlan } from "@/lib/server/duties";
import { getSchoolData } from "@/lib/server/schools";
import type { ActionResult } from "./actions";

/** Bewaart het toezichtrooster. Wie de gegevens mag bewerken (beheerder, roostermaker), plant de toezichten. */
export async function saveDutyPlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag in deze school geen toezichten plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanDutyPlan(stored.data, input);
  if (!clean.ok) return clean;
  await storeDutyPlan(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
