"use server";

import { randomUUID } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { schedule, schoolData } from "@/db/schema";
import { auth } from "@/lib/auth";
import { dutchError } from "@/lib/errors";
import { can, invitableRoles, isAdmin, roles, type RoleName } from "@/lib/permissions";
import { parseSchoolData } from "@/lib/school-schema";
import { getMembership, requireSession } from "@/lib/server/session";
import { demoSchoolData, emptySchoolData } from "@/lib/server/schools";
import type { Pin, Placement, Score } from "@/lib/types";

export type ActionResult = { ok: true } | { ok: false; error: string };

function slugify(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${base || "school"}-${randomUUID().slice(0, 6)}`;
}

function errorMessage(e: unknown, fallback: string) {
  const body = e && typeof e === "object" && "body" in e ? (e as { body?: { code?: string } }).body : undefined;
  return dutchError(body?.code, fallback);
}

/** Controleert of de gebruiker lid is en de gevraagde actie mag doen. */
async function authorize(organizationId: string, resource: "gegevens" | "rooster", action: string) {
  const session = await requireSession(`/scholen/${organizationId}`);
  const membership = await getMembership(organizationId, session.user.id);
  if (!membership || !can(membership.role, resource, action)) return null;
  return { session, membership };
}

export async function createSchool(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const session = await requireSession("/scholen");
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { ok: false, error: "Geef de school een naam van minstens 2 tekens." };
  const withDemo = form.get("demo") === "on";

  let organizationId: string;
  try {
    const org = await auth.api.createOrganization({
      headers: await headers(),
      body: { name, slug: slugify(name) },
    });
    if (!org) return { ok: false, error: "De school kon niet aangemaakt worden." };
    organizationId = org.id;
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De school kon niet aangemaakt worden.") };
  }

  await db.insert(schoolData).values({
    organizationId,
    data: withDemo ? demoSchoolData() : emptySchoolData(),
    updatedBy: session.user.id,
  });
  redirect(`/scholen/${organizationId}`);
}

/**
 * Bewaart de gegevens van een school. `expectedVersion` is de versie waarop de
 * gebruiker begon te bewerken: is die intussen veranderd, dan wordt niets overschreven.
 */
export async function saveSchoolData(
  organizationId: string,
  input: unknown,
  expectedVersion: number,
): Promise<ActionResult & { version?: number }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  const parsed = parseSchoolData(input);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const updated = await db
    .update(schoolData)
    .set({
      data: parsed.data,
      version: sql`${schoolData.version} + 1`,
      updatedAt: new Date(),
      updatedBy: ok.session.user.id,
    })
    .where(and(eq(schoolData.organizationId, organizationId), eq(schoolData.version, expectedVersion)))
    .returning({ version: schoolData.version });
  if (updated.length === 0) {
    return {
      ok: false,
      error: "Een collega heeft de gegevens intussen gewijzigd. Herlaad de pagina om verder te werken; je wijzigingen hier gaan dan verloren.",
    };
  }
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true, version: updated[0].version };
}

export async function saveSchedule(input: {
  organizationId: string;
  name: string;
  placements: Placement[];
  pins: Pin[];
  score: Score | null;
  dataVersion: number;
}): Promise<ActionResult & { id?: string }> {
  const ok = await authorize(input.organizationId, "rooster", "berekenen");
  if (!ok) return { ok: false, error: "Je mag in deze school geen roosters bewaren." };
  const name = input.name.trim().slice(0, 80) || "Naamloze versie";
  const id = randomUUID();
  await db.insert(schedule).values({
    id,
    organizationId: input.organizationId,
    name,
    placements: input.placements,
    pins: input.pins,
    score: input.score,
    dataVersion: input.dataVersion,
    createdBy: ok.session.user.id,
  });
  revalidatePath(`/scholen/${input.organizationId}`);
  return { ok: true, id };
}

/** Publiceert één versie; de vorige gepubliceerde versie wordt terug een concept. */
export async function publishSchedule(organizationId: string, scheduleId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen roosters publiceren." };
  await db.transaction(async (tx) => {
    await tx
      .update(schedule)
      .set({ status: "concept" })
      .where(and(eq(schedule.organizationId, organizationId), ne(schedule.id, scheduleId)));
    await tx
      .update(schedule)
      .set({ status: "gepubliceerd" })
      .where(and(eq(schedule.organizationId, organizationId), eq(schedule.id, scheduleId)));
  });
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true };
}

export async function deleteSchedule(organizationId: string, scheduleId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "berekenen");
  if (!ok) return { ok: false, error: "Je mag in deze school geen roosters verwijderen." };
  await db.delete(schedule).where(and(eq(schedule.organizationId, organizationId), eq(schedule.id, scheduleId)));
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true };
}

const isRole = (r: string): r is RoleName => r in roles;

export async function inviteColleague(
  organizationId: string,
  email: string,
  role: string,
): Promise<ActionResult & { invitationId?: string }> {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const membership = await getMembership(organizationId, session.user.id);
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return { ok: false, error: "Dat e-mailadres klopt niet." };
  if (!isRole(role)) return { ok: false, error: "Kies een geldige rol." };
  if (!invitableRoles(membership?.role).includes(role)) {
    return { ok: false, error: "Je mag niemand met deze rol uitnodigen." };
  }
  try {
    const invitation = await auth.api.createInvitation({
      headers: await headers(),
      body: { email: clean, role, organizationId },
    });
    revalidatePath(`/scholen/${organizationId}/team`);
    return { ok: true, invitationId: invitation?.id };
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De uitnodiging kon niet gemaakt worden.") };
  }
}

export async function cancelInvitation(organizationId: string, invitationId: string): Promise<ActionResult> {
  try {
    await auth.api.cancelInvitation({ headers: await headers(), body: { invitationId } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De uitnodiging kon niet ingetrokken worden.") };
  }
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true };
}

/** Alleen een beheerder mag rollen wijzigen of leden verwijderen. */
async function requireAdmin(organizationId: string) {
  const session = await requireSession(`/scholen/${organizationId}/team`);
  const membership = await getMembership(organizationId, session.user.id);
  return isAdmin(membership?.role);
}

export async function changeRole(organizationId: string, memberId: string, role: string): Promise<ActionResult> {
  if (!isRole(role)) return { ok: false, error: "Kies een geldige rol." };
  if (!(await requireAdmin(organizationId))) return { ok: false, error: "Alleen een beheerder mag rollen aanpassen." };
  try {
    await auth.api.updateMemberRole({ headers: await headers(), body: { memberId, role, organizationId } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De rol kon niet aangepast worden.") };
  }
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true };
}

export async function removeColleague(organizationId: string, memberId: string): Promise<ActionResult> {
  if (!(await requireAdmin(organizationId))) return { ok: false, error: "Alleen een beheerder mag leden verwijderen." };
  try {
    await auth.api.removeMember({ headers: await headers(), body: { memberIdOrEmail: memberId, organizationId } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "Deze collega kon niet verwijderd worden.") };
  }
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true };
}

export async function acceptInvitation(invitationId: string): Promise<ActionResult> {
  await requireSession(`/uitnodiging/${invitationId}`);
  let organizationId: string | undefined;
  try {
    const result = await auth.api.acceptInvitation({ headers: await headers(), body: { invitationId } });
    organizationId = result?.invitation.organizationId;
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De uitnodiging kon niet aanvaard worden.") };
  }
  redirect(organizationId ? `/scholen/${organizationId}` : "/scholen");
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
