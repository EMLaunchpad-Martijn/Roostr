"use server";

import { revalidatePath } from "next/cache";
import { cleanExamPlan } from "@/lib/exams";
import { authorize } from "@/lib/server/authorize";
import { storeExamPlan } from "@/lib/server/exams";
import { getSchoolData } from "@/lib/server/schools";
import type { ActionResult } from "./actions";

/** Bewaart het examenrooster. Beheerder, roostermaker en directie plannen het. */
export async function saveExamPlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen examens plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanExamPlan(stored.data, input);
  if (!clean.ok) return clean;
  await storeExamPlan(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
