"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { absenceReportedMail, substitutionMail } from "@/lib/mail-templates";
import { can } from "@/lib/permissions";
import { membersWho } from "@/lib/server/approval";
import { getTeacherLink } from "@/lib/server/teachers";
import { dayOf } from "@/lib/wish-period";
import { authorize } from "@/lib/server/authorize";
import { getDutyPlan } from "@/lib/server/duties";
import { mailEnabled, sendMail } from "@/lib/server/mail";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getSubstitutionDay, storeSubstitutionDay } from "@/lib/server/substitutions";
import { listLinkedTeachers } from "@/lib/server/teachers";
import {
  affectedDuties,
  affectedLessons,
  absencePartLabels,
  canWithdrawOwnAbsence,
  cleanSubstitutionDay,
  schoolOpen,
  dayIndexOf,
  MAX_EXTEND_DAYS,
  newSubstitutes,
  schoolDaysAfter,
  withAbsence,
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

/**
 * Meldt een leerkracht ook afwezig op de volgende lesdagen tot en met `until` (de hele dag, met
 * dezelfde opmerking). Op die dagen zijn de lessen nog niet geregeld: dat gebeurt per dag.
 */
export async function extendAbsence(
  organizationId: string,
  date: string,
  input: { teacherId: string; note: string },
  until: string,
): Promise<ActionResult & { days?: string[]; limited?: boolean }> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen vervangingen plannen." };
  if (!parseIsoDate(date) || !parseIsoDate(until) || until <= date) return { ok: false, error: "Kies een einddatum na deze dag." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  if (!stored.data.teachers.some((t) => t.id === input.teacherId)) return { ok: false, error: "Die leerkracht bestaat niet meer." };
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 200) : "";
  const days = schoolDaysAfter(stored.data, date, until);
  if (days.length === 0) return { ok: false, error: "Tussen deze dag en die einddatum is er geen lesdag." };
  for (const d of days) {
    const day = await getSubstitutionDay(organizationId, d);
    await storeSubstitutionDay(organizationId, d, withAbsence(day, { teacherId: input.teacherId, part: null, note }), ok.session.user.id);
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  // Langer dan MAX_EXTEND_DAYS lesdagen: de rest meldt de roostermaker later.
  return { ok: true, days, limited: days.length === MAX_EXTEND_DAYS && days.at(-1)! < until };
}

const MAX_OWN_NOTE = 200;

/**
 * Een leerkracht meldt zichzelf afwezig (vandaag of later), met een halve dag en een korte
 * opmerking naar keuze. Een reden zoals een ziekte is niet nodig. Wie vervangingen regelt, krijgt
 * een mail als er een mailserver is.
 */
export async function reportOwnAbsence(
  organizationId: string,
  date: string,
  input: { part: string | null; note: string },
): Promise<ActionResult & { mailed?: number }> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const teacher = stored.data.teachers.find((t) => t.id === teacherId);
  if (!teacher) return { ok: false, error: "Je account is niet aan een leerkracht gekoppeld. Vraag dat aan de roostermaker." };
  if (!parseIsoDate(date)) return { ok: false, error: "Die datum bestaat niet." };
  if (date < dayOf(new Date())) return { ok: false, error: "Een afwezigheid melden kan alleen voor vandaag of later." };
  if (dayIndexOf(stored.data.grid, date) === null || !stored.data.grid.periods.some((_, p) => schoolOpen(stored.data, date, p))) {
    return { ok: false, error: "Op die dag is er geen les." };
  }
  if (!(await listSchedules(organizationId)).some((s) => s.status === "gepubliceerd")) return { ok: false, error: "Er is nog geen gepubliceerd rooster." };
  const part = input.part === "voormiddag" || input.part === "namiddag" ? input.part : null;
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > MAX_OWN_NOTE) return { ok: false, error: `De opmerking is langer dan ${MAX_OWN_NOTE} tekens.` };
  const day = await getSubstitutionDay(organizationId, date);
  if (day.absences.some((a) => a.teacherId === teacher.id)) return { ok: false, error: "Je staat die dag al afwezig." };
  await storeSubstitutionDay(organizationId, date, withAbsence(day, { teacherId: teacher.id, part, note, self: true }), ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");

  let mailed = 0;
  if (mailEnabled()) {
    const planners = (await membersWho(organizationId, (role) => can(role, "rooster", "publiceren"))).filter((m) => m.userId !== ok.session.user.id);
    mailed = planners.length;
    const url = `${origin()}/scholen/${organizationId}/vervangingen?datum=${date}`;
    const schoolName = ok.membership.schoolName;
    after(async () => {
      for (const m of planners) {
        try {
          await sendMail(
            m.email,
            absenceReportedMail({ name: m.name, teacherName: teacher.name, schoolName, dateText: longDate(date), partText: absencePartLabels[part ?? "dag"], note, url }),
          );
        } catch (e) {
          console.error("De roostermaker verwittigen lukte niet:", e);
        }
      }
    });
  }
  return { ok: true, mailed };
}

/** Trekt een zelf gemelde afwezigheid in, zolang de roostermaker nog niets geregeld heeft. */
export async function withdrawOwnAbsence(organizationId: string, date: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const stored = await getSchoolData(organizationId);
  if (!stored || !teacherId) return { ok: false, error: "Je account is niet aan een leerkracht gekoppeld." };
  if (!parseIsoDate(date)) return { ok: false, error: "Die datum bestaat niet." };
  const published = (await listSchedules(organizationId)).find((s) => s.status === "gepubliceerd");
  const day = await getSubstitutionDay(organizationId, date);
  const refusal = canWithdrawOwnAbsence(stored.data, published?.placements ?? [], date, day, teacherId, await getDutyPlan(organizationId));
  if (refusal) return { ok: false, error: refusal };
  await storeSubstitutionDay(organizationId, date, { ...day, absences: day.absences.filter((a) => a.teacherId !== teacherId) }, ok.session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
