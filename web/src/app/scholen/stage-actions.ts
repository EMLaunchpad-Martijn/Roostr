"use server";

import { revalidatePath } from "next/cache";
import { cleanStagePlan } from "@/lib/stages";
import { authorize } from "@/lib/server/authorize";
import { getSchoolData } from "@/lib/server/schools";
import { storeStagePlan } from "@/lib/server/stages";
import type { ActionResult } from "./actions";

/** Bewaart de stages en stagebezoeken. Wie de gegevens mag bewerken (beheerder, roostermaker), plant ze. */
export async function saveStagePlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag in deze school geen stages plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanStagePlan(stored.data, input);
  if (!clean.ok) return clean;
  await storeStagePlan(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
