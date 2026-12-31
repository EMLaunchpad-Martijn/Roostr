"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { cleanCarePlan, pruneCarePlan } from "@/lib/care";
import { careChangeNotes } from "@/lib/care-notes";
import { authorize } from "@/lib/server/authorize";
import { getCarePlan, storeCarePlan } from "@/lib/server/care";
import { notify } from "@/lib/server/notifications";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { listTeacherLinks } from "@/lib/server/teachers";
import type { ActionResult } from "./actions";

/** Bewaart de begeleiding van leerlingen. Wie de gegevens mag bewerken (beheerder, roostermaker), plant ze. */
export async function saveCarePlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag in deze school geen begeleiding plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanCarePlan(stored.data, input);
  if (!clean.ok) return clean;
  const before = pruneCarePlan(stored.data, await getCarePlan(organizationId));
  await storeCarePlan(organizationId, clean.value, ok.session.user.id);
  // Een melding voor de begeleiders, klastitularissen en leerkrachten van de lessen voor wie iets verandert (niet voor wie bewaart), na het antwoord.
  const saver = ok.session.user.id;
  after(async () => {
    const published = (await listSchedules(organizationId)).find((s) => s.status === "gepubliceerd");
    const notes = careChangeNotes(stored.data, before, clean.value, published?.placements ?? []);
    if (notes.size === 0) return;
    const links = await listTeacherLinks(organizationId);
    for (const [teacherId, text] of notes) {
      const users = links.filter((l) => l.teacherId === teacherId && l.userId !== saver).map((l) => l.userId);
      await notify(organizationId, users, { kind: "begeleiding", text, href: `/scholen/${organizationId}/begeleiding` });
    }
  });
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
