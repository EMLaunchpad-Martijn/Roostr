"use server";

import { revalidatePath } from "next/cache";
import { parseIsoDate } from "@/lib/holidays";
import { authorize } from "@/lib/server/authorize";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { storeSubstitutionDay } from "@/lib/server/substitutions";
import { getDutyPlan } from "@/lib/server/duties";
import { affectedDuties, affectedLessons, cleanSubstitutionDay, dayIndexOf, relevantDutySubstitutions, relevantSubstitutions } from "@/lib/substitutions";
import type { ActionResult } from "./actions";

/**
 * Bewaart wie op deze dag afwezig is en wat er met hun lessen gebeurt. Alleen wie een rooster
 * mag publiceren (beheerder, roostermaker, directie) plant vervangingen.
 */
export async function saveSubstitutionDay(organizationId: string, date: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen plannen." };
  const d = parseIsoDate(date);
  if (!d || d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100) return { ok: false, error: "Die datum bestaat niet." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const school = { name: ok.membership.schoolName, ...stored.data };
  if (dayIndexOf(school.grid, date) === null) return { ok: false, error: "Op die dag is er geen les." };
  const clean = cleanSubstitutionDay(school, input);
  if (!clean.ok) return clean;
  const published = (await listSchedules(organizationId)).find((s) => s.status === "gepubliceerd");
  if (!published) return { ok: false, error: "Publiceer eerst een rooster: vervangingen gaan over het gepubliceerde rooster." };
  const affected = affectedLessons(school, published.placements, date, clean.value.absences);
  const duties = affectedDuties(school, await getDutyPlan(organizationId), date, clean.value.absences);
  const day = {
    absences: clean.value.absences,
    substitutions: relevantSubstitutions(affected, clean.value.substitutions),
    duties: relevantDutySubstitutions(duties, clean.value.duties),
  };
  await storeSubstitutionDay(organizationId, date, day, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
