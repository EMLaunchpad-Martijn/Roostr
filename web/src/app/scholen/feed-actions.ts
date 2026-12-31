"use server";

import { revalidatePath } from "next/cache";
import { newFeedToken } from "@/lib/calendar-feed";
import { authorize } from "@/lib/server/authorize";
import { setFeedToken } from "@/lib/server/teachers";
import type { ActionResult } from "./actions";

const notLinked = "Je account is niet aan een leerkracht gekoppeld. Vraag dat aan de roostermaker.";

/** Maakt een (nieuwe) geheime link voor het eigen agenda-abonnement. Een vorige link werkt daarna niet meer. */
export async function createFeedLink(organizationId: string): Promise<ActionResult & { token?: string }> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const token = newFeedToken();
  if (!(await setFeedToken(organizationId, ok.session.user.id, token))) return { ok: false, error: notLinked };
  revalidatePath(`/scholen/${organizationId}/mijn-dag`);
  return { ok: true, token };
}

/** Zet het eigen agenda-abonnement uit: de agenda haalt dan niets meer op. */
export async function disableFeedLink(organizationId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  await setFeedToken(organizationId, ok.session.user.id, null);
  revalidatePath(`/scholen/${organizationId}/mijn-dag`);
  return { ok: true };
}
