"use server";

import { authorize } from "@/lib/server/authorize";
import { markAllRead } from "@/lib/server/notifications";
import type { ActionResult } from "./actions";

/** Zet alle meldingen van dit lid in deze school op gelezen. */
export async function markNotificationsRead(organizationId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  await markAllRead(organizationId, ok.session.user.id);
  return { ok: true };
}
