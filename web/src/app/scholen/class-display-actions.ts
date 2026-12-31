"use server";

import { revalidatePath } from "next/cache";
import { cleanPictoChoices, subjectsOf } from "@/lib/pictos";
import { newScreenToken } from "@/lib/screen";
import { authorize } from "@/lib/server/authorize";
import { setClassScreenToken, storePictos } from "@/lib/server/class-display";
import { getSchoolData } from "@/lib/server/schools";
import type { ActionResult } from "./actions";

/** Bewaart de pictogrammen per vak. Wie de gegevens mag bewerken. */
export async function savePictos(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanPictoChoices(subjectsOf(stored.data), input);
  if (!clean.ok) return clean;
  await storePictos(organizationId, clean.value, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}/dagplanning`);
  return { ok: true };
}

/** Maakt een (nieuwe) geheime link voor het digibord in de klassen; een vorige werkt dan niet meer. */
export async function createClassScreenLink(organizationId: string): Promise<ActionResult & { token?: string }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Alleen wie het rooster publiceert, maakt deze link." };
  const token = newScreenToken();
  await setClassScreenToken(organizationId, token, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}/dagplanning`);
  return { ok: true, token };
}

/** Zet de link voor het digibord uit. */
export async function disableClassScreenLink(organizationId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Alleen wie het rooster publiceert, zet deze link uit." };
  await setClassScreenToken(organizationId, null, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}/dagplanning`);
  return { ok: true };
}
