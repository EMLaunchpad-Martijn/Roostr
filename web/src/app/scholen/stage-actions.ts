"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { cleanStagePlan, pruneStagePlan } from "@/lib/stages";
import { stageChangeNotes } from "@/lib/stage-notes";
import { dayOf } from "@/lib/wish-period";
import { notify } from "@/lib/server/notifications";
import { listTeacherLinks } from "@/lib/server/teachers";
import { authorize } from "@/lib/server/authorize";
import { getSchoolData } from "@/lib/server/schools";
import { getStagePlan, storeStagePlan } from "@/lib/server/stages";
import type { ActionResult } from "./actions";

/** Bewaart de stages en stagebezoeken. Wie de gegevens mag bewerken (beheerder, roostermaker), plant ze. */
export async function saveStagePlan(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag in deze school geen stages plannen." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const clean = cleanStagePlan(stored.data, input);
  if (!clean.ok) return clean;
  const before = pruneStagePlan(stored.data, await getStagePlan(organizationId));
  await storeStagePlan(organizationId, clean.value, ok.session.user.id);
  // Een melding voor wie een stage begeleidt of bezoekt en voor de klastitularis, als er voor hen iets verandert.
  const saver = ok.session.user.id;
  after(async () => {
    const notes = stageChangeNotes(stored.data, before, clean.value, dayOf(new Date()));
    if (notes.size === 0) return;
    const links = await listTeacherLinks(organizationId);
    for (const [teacherId, text] of notes) {
      const users = links.filter((l) => l.teacherId === teacherId && l.userId !== saver).map((l) => l.userId);
      await notify(organizationId, users, { kind: "stage", text, href: `/scholen/${organizationId}/stages` });
    }
  });
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
