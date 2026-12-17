"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { substitutionMail } from "@/lib/mail-templates";
import { authorize } from "@/lib/server/authorize";
import { getDutyPlan } from "@/lib/server/duties";
import { mailEnabled, sendMail } from "@/lib/server/mail";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getSubstitutionDay, storeSubstitutionDay } from "@/lib/server/substitutions";
import { listLinkedTeachers } from "@/lib/server/teachers";
import {
  affectedDuties,
  affectedLessons,
  cleanSubstitutionDay,
  dayIndexOf,
  newSubstitutes,
  relevantDutySubstitutions,
  relevantSubstitutions,
  substituteItems,
} from "@/lib/substitutions";
import type { ActionResult } from "./actions";

const origin = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

/**
 * Bewaart wie op deze dag afwezig is en wat er met hun lessen gebeurt. Alleen wie een rooster
 * mag publiceren (beheerder, roostermaker, directie) plant vervangingen. Met `notify` krijgen
 * vervangers met een account een mail, maar alleen als ze er iets nieuws bij krijgen.
 */
export async function saveSubstitutionDay(
  organizationId: string,
  date: string,
  input: unknown,
  notify = false,
): Promise<ActionResult & { mailed?: number }> {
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
  const plan = await getDutyPlan(organizationId);
  const duties = affectedDuties(school, plan, date, clean.value.absences);
  const day = {
    absences: clean.value.absences,
    substitutions: relevantSubstitutions(affected, clean.value.substitutions),
    duties: relevantDutySubstitutions(duties, clean.value.duties),
  };
  const before = notify ? substituteItems(school, published.placements, date, await getSubstitutionDay(organizationId, date), plan) : null;
  await storeSubstitutionDay(organizationId, date, day, ok.session.user.id);
  let mailed = 0;
  if (before && mailEnabled()) {
    const items = substituteItems(school, published.placements, date, day, plan);
    const fresh = new Set(newSubstitutes(before, items));
    const receivers = (await listLinkedTeachers(organizationId)).filter((t) => fresh.has(t.teacherId) && t.userId !== ok.session.user.id);
    mailed = receivers.length;
    const url = `${origin()}/scholen/${organizationId}/vervangingen?datum=${date}`;
    const schoolName = ok.membership.schoolName;
    after(async () => {
      for (const r of receivers) {
        try {
          const list = (items.get(r.teacherId) ?? []).map((i) => i.text);
          await sendMail(r.email, substitutionMail({ name: r.userName, schoolName, dateText: longDate(date), items: list, url }));
        } catch (e) {
          console.error("Een vervanger verwittigen lukte niet:", e);
        }
      }
    });
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, mailed };
}
