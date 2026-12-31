"use server";

import { authorize } from "@/lib/server/authorize";
import { cleanPreference } from "@/lib/notifications";
import { markAllRead } from "@/lib/server/notifications";
import { saveNotificationPreference } from "@/lib/server/push";
import type { ActionResult } from "./actions";

/** Zet alle meldingen van dit lid in deze school op gelezen. */
export async function markNotificationsRead(organizationId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  await markAllRead(organizationId, ok.session.user.id);
  return { ok: true };
}

/** Welke meldingen dit lid in deze school als pushbericht wil, en of 's avonds en 's nachts stil moet blijven. */
export async function setNotificationPreference(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const pref = cleanPreference(input);
  if (!pref) return { ok: false, error: "Deze keuze kan Roostr niet bewaren." };
  await saveNotificationPreference(organizationId, ok.session.user.id, pref);
  return { ok: true };
}
