"use server";

import { revalidatePath } from "next/cache";
import { newScreenToken } from "@/lib/screen";
import { authorize } from "@/lib/server/authorize";
import { setScreenToken } from "@/lib/server/screen";
import type { ActionResult } from "./actions";

/**
 * Maakt een (nieuwe) geheime link voor het scherm in de leraarskamer. Een vorige link werkt daarna
 * niet meer. Alleen wie vervangingen regelt.
 */
export async function createScreenLink(organizationId: string): Promise<ActionResult & { token?: string }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen regelen." };
  const token = newScreenToken();
  await setScreenToken(organizationId, token);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, token };
}

/** Zet de link van het scherm uit. */
export async function disableScreenLink(organizationId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen regelen." };
  await setScreenToken(organizationId, null);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
