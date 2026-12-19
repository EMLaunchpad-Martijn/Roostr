"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { teacherLink } from "@/db/schema";
import { canLeave } from "@/lib/account";
import { auth } from "@/lib/auth";
import { dutchError } from "@/lib/errors";
import { parseLogo } from "@/lib/logo";
import { isAdmin } from "@/lib/permissions";
import { hasPassword, listExitMemberships } from "@/lib/server/account";
import { storeSchoolLogo } from "@/lib/server/logo";
import { storeHiddenPages } from "@/lib/server/school-pages";
import { cleanHiddenPages } from "@/lib/quick-nav";
import { storeTwoFactorPolicy } from "@/lib/server/security";
import { cleanPolicy, policyText, twoFactorRequiredFor } from "@/lib/two-factor";
import { getMembership, requireSession } from "@/lib/server/session";

export type SchoolResult = { ok: true; message?: string } | { ok: false; error: string };

function errorMessage(e: unknown, fallback: string) {
  const body = e && typeof e === "object" && "body" in e ? (e as { body?: { code?: string } }).body : undefined;
  return dutchError(body?.code, fallback);
}

/** Namen vergelijken zoals een mens ze overtypt: hoofdletters en spaties aan de rand tellen niet. */
const same = (a: string, b: string) => a.trim().toLocaleLowerCase("nl") === b.trim().toLocaleLowerCase("nl");

export async function renameSchool(organizationId: string, _prev: SchoolResult | null, form: FormData): Promise<SchoolResult> {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const membership = await getMembership(organizationId, session.user.id);
  if (!isAdmin(membership?.role)) return { ok: false, error: "Alleen een beheerder mag de naam van de school wijzigen." };
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { ok: false, error: "Geef de school een naam van minstens 2 tekens." };
  if (name.length > 80) return { ok: false, error: "Kies een naam van hoogstens 80 tekens." };
  try {
    await auth.api.updateOrganization({ headers: await headers(), body: { organizationId, data: { name } } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De naam kon niet aangepast worden.") };
  }
  revalidatePath("/scholen", "layout");
  return { ok: true, message: "De naam is aangepast." };
}

/** Bewaart het logo van de school (een data-URL in PNG of JPEG), of haalt het weg met null. Alleen een beheerder. */
export async function saveSchoolLogo(organizationId: string, input: string | null): Promise<SchoolResult> {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const membership = await getMembership(organizationId, session.user.id);
  if (!isAdmin(membership?.role)) return { ok: false, error: "Alleen een beheerder mag het logo van de school wijzigen." };
  if (input === null) {
    await storeSchoolLogo(organizationId, null, session.user.id);
    revalidatePath("/scholen", "layout");
    return { ok: true, message: "Het logo is weggehaald." };
  }
  const logo = parseLogo(input);
  if (!logo.ok) return logo;
  await storeSchoolLogo(organizationId, logo.value, session.user.id);
  revalidatePath("/scholen", "layout");
  return { ok: true, message: "Het logo is bewaard." };
}

/** Welke onderdelen de school niet in de bovenbalk wil. Alleen een beheerder kiest dat, voor iedereen in de school. */
export async function saveHiddenPages(organizationId: string, input: unknown): Promise<SchoolResult> {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const membership = await getMembership(organizationId, session.user.id);
  if (!isAdmin(membership?.role)) return { ok: false, error: "Alleen een beheerder mag kiezen wat in de bovenbalk staat." };
  await storeHiddenPages(organizationId, cleanHiddenPages(input), session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, message: "Bewaard. De bovenbalk is aangepast voor iedereen in de school." };
}

/** Wie in deze school tweestapsverificatie moet aanzetten. Alleen een beheerder, en alleen als die het zelf al aan heeft. */
export async function saveTwoFactorPolicy(organizationId: string, input: unknown): Promise<SchoolResult> {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const membership = await getMembership(organizationId, session.user.id);
  if (!isAdmin(membership?.role)) return { ok: false, error: "Alleen een beheerder mag tweestapsverificatie verplicht maken." };
  const policy = cleanPolicy(input);
  if (twoFactorRequiredFor(policy, membership?.role) && session.user.twoFactorEnabled !== true && (await hasPassword(session.user.id))) {
    return { ok: false, error: "Zet eerst zelf tweestapsverificatie aan bij Mijn account. Anders zou je jezelf buitensluiten." };
  }
  await storeTwoFactorPolicy(organizationId, policy, session.user.id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, message: `Bewaard. ${policyText(policy)}` };
}

/** Verwijdert de school met alles erin. Wie dat vraagt, typt eerst de naam van de school over. */
export async function deleteSchool(organizationId: string, _prev: SchoolResult | null, form: FormData): Promise<SchoolResult> {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const membership = await getMembership(organizationId, session.user.id);
  if (!membership || !isAdmin(membership.role)) return { ok: false, error: "Alleen een beheerder mag de school verwijderen." };
  if (!same(String(form.get("confirm") ?? ""), membership.schoolName)) {
    return { ok: false, error: `Typ de naam van de school over om te bevestigen: ${membership.schoolName}` };
  }
  try {
    await auth.api.deleteOrganization({ headers: await headers(), body: { organizationId } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De school kon niet verwijderd worden.") };
  }
  revalidatePath("/scholen", "layout");
  redirect("/scholen");
}

/** De school verlaten: je ziet ze niet meer en bent niet langer aan een leerkracht gekoppeld. */
export async function leaveSchool(organizationId: string): Promise<SchoolResult> {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const mine = (await listExitMemberships(session.user.id)).find((m) => m.schoolId === organizationId);
  if (!mine) return { ok: false, error: "Je werkt niet mee aan deze school." };
  if (!canLeave(mine)) {
    return {
      ok: false,
      error:
        mine.otherMembers === 0
          ? "Je bent het enige lid van deze school. Verwijder de school als je ze niet meer nodig hebt."
          : "Een school heeft altijd minstens één beheerder nodig. Maak eerst een collega beheerder.",
    };
  }
  try {
    await auth.api.leaveOrganization({ headers: await headers(), body: { organizationId } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De school verlaten lukte niet.") };
  }
  await db.delete(teacherLink).where(and(eq(teacherLink.organizationId, organizationId), eq(teacherLink.userId, session.user.id)));
  revalidatePath("/scholen", "layout");
  redirect("/scholen");
}
