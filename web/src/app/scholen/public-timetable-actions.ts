"use server";

import { revalidatePath } from "next/cache";
import { newScreenToken } from "@/lib/screen";
import { authorize } from "@/lib/server/authorize";
import { getPublicTimetable, setPublicTimetableTeachers, setPublicTimetableToken } from "@/lib/server/public-timetable";
import type { ActionResult } from "./actions";

/** Maakt een (nieuwe) geheime link voor ouders en leerlingen; een vorige werkt dan niet meer. */
export async function createPublicTimetableLink(organizationId: string): Promise<ActionResult & { token?: string }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Alleen wie het rooster publiceert, maakt deze link." };
  const token = newScreenToken();
  await setPublicTimetableToken(organizationId, token, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true, token };
}

/** Zet de link voor ouders en leerlingen uit. */
export async function disablePublicTimetableLink(organizationId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Alleen wie het rooster publiceert, zet deze link uit." };
  await setPublicTimetableToken(organizationId, null, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true };
}

/** Kiest of de namen van de leerkrachten op het rooster voor ouders en leerlingen staan. */
export async function setPublicTimetableShowTeachers(organizationId: string, showTeachers: boolean): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Alleen wie het rooster publiceert, kiest dit." };
  if (typeof showTeachers !== "boolean") return { ok: false, error: "Kies ja of nee." };
  if (!(await getPublicTimetable(organizationId))) return { ok: false, error: "Maak eerst een link." };
  await setPublicTimetableTeachers(organizationId, showTeachers, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true };
}
