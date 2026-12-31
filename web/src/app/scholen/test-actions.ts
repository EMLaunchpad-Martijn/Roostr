"use server";

import { revalidatePath } from "next/cache";
import { classesOf, cleanLimits, cleanTestInput, limitProblems, mondayOfIso } from "@/lib/class-tests";
import { addDays, isoDate, parseIsoDate } from "@/lib/holidays";
import { can } from "@/lib/permissions";
import { dayIndexOf, schoolOpen } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";
import { getDailySchoolData } from "@/lib/server/activities";
import { authorize } from "@/lib/server/authorize";
import { deleteClassTest, getClassTest, getTestLimits, insertClassTest, listClassTests, saveTestLimits } from "@/lib/server/class-tests";
import { getTeacherLink } from "@/lib/server/teachers";
import type { ActionResult } from "./actions";

/**
 * Zet een toets of taak bij een klas. Een leerkracht doet dat voor de eigen klassen, vanaf vandaag; wie het
 * rooster mag publiceren, voor elke klas en op elke dag. Komt een klas boven de grens, dan weigert Roostr;
 * alleen wie het rooster mag publiceren, kan dat met `force` toch doen.
 */
export async function addClassTest(organizationId: string, input: unknown, force = false): Promise<ActionResult & { problems?: string[] }> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const planner = can(ok.membership.role, "rooster", "publiceren");
  const own = await getTeacherLink(organizationId, ok.session.user.id);
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const data = stored.data;
  const clean = cleanTestInput(data, input);
  if (!clean.ok) return clean;
  const test = clean.value;
  if (!planner) {
    if (!own || !data.teachers.some((t) => t.id === own)) return { ok: false, error: "Je account is niet aan een leerkracht gekoppeld. Vraag dat aan de roostermaker." };
    const mine = new Set(classesOf(data, own));
    if (test.classIds.some((c) => !mine.has(c))) return { ok: false, error: "Je kan alleen een toets zetten bij een klas waaraan je lesgeeft." };
    if (test.date < dayOf(new Date())) return { ok: false, error: "Een toets plannen kan alleen voor vandaag of later." };
    test.teacherId = own;
  } else if (!test.teacherId && own && data.teachers.some((t) => t.id === own)) {
    test.teacherId = own;
  }
  if (dayIndexOf(data.grid, test.date) === null || !data.grid.periods.some((_, p) => schoolOpen(data, test.date, p))) {
    return { ok: false, error: "Op die dag is er geen les." };
  }
  if (test.period !== null && !schoolOpen(data, test.date, test.period)) return { ok: false, error: "Op dat lesuur is er geen les." };
  const monday = mondayOfIso(test.date);
  const existing = await listClassTests(organizationId, monday, isoDate(addDays(parseIsoDate(monday)!, 6)));
  const problems = limitProblems(data, existing, test, await getTestLimits(organizationId));
  if (problems.length > 0 && !(force && planner)) {
    return { ok: false, error: problems.join(" "), problems };
  }
  await insertClassTest(organizationId, ok.session.user.id, test);
  revalidatePath(`/scholen/${organizationId}/toetsen`);
  revalidatePath(`/scholen/${organizationId}/mijn-dag`);
  return { ok: true };
}

/** Haalt een toets weg: wie ze zette, de leerkracht van de toets, of wie het rooster mag publiceren. */
export async function removeClassTest(organizationId: string, id: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const test = await getClassTest(organizationId, id);
  if (!test) return { ok: false, error: "Deze toets bestaat niet meer." };
  const own = await getTeacherLink(organizationId, ok.session.user.id);
  const allowed = can(ok.membership.role, "rooster", "publiceren") || test.createdBy === ok.session.user.id || (own !== null && test.teacherId === own);
  if (!allowed) return { ok: false, error: "Alleen wie de toets zette (of de roostermaker) kan ze weghalen." };
  await deleteClassTest(organizationId, id);
  revalidatePath(`/scholen/${organizationId}/toetsen`);
  revalidatePath(`/scholen/${organizationId}/mijn-dag`);
  return { ok: true };
}

/** Hoeveel toetsen een klas hoogstens krijgt per dag en per week. */
export async function setTestLimits(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Alleen de roostermaker of de directie kiest de grenzen." };
  const clean = cleanLimits(input);
  if (!clean.ok) return clean;
  await saveTestLimits(organizationId, clean.value);
  revalidatePath(`/scholen/${organizationId}/toetsen`);
  return { ok: true };
}
