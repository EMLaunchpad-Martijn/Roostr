"use server";

import { revalidatePath } from "next/cache";
import { cleanMeetingPlan } from "@/lib/meetings";
import { authorize } from "@/lib/server/authorize";
import { storeMeetingPlan } from "@/lib/server/meetings";
import { getSchoolData } from "@/lib/server/schools";
import type { ActionResult } from "./actions";

/** Bewaart het overleg. Wie de gegevens mag bewerken (beheerder, roostermaker), plant het. */
export async function saveMeetingPlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag in deze school geen overleg plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanMeetingPlan(stored.data, input);
  if (!clean.ok) return clean;
  await storeMeetingPlan(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
