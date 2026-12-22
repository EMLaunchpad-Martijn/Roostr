"use server";

import { randomUUID } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { classDisplay, member, schedule, scheduleComment, schoolData, schoolLogo, schoolPagesHidden, schoolSecurity, teacherLink, user, wishRequest } from "@/db/schema";
import { plannable, publishBlocker } from "@/lib/approval";
import { auth } from "@/lib/auth";
import { dutchError } from "@/lib/errors";
import { invitableRoles, isAdmin, roles, type RoleName } from "@/lib/permissions";
import { parseSchoolData, type SchoolData } from "@/lib/school-schema";
import { authorize } from "@/lib/server/authorize";
import { archiveVersion, getDataVersion } from "@/lib/server/data-history";
import { getMembership, requireSession } from "@/lib/server/session";
import { dataStatus, setEditing } from "@/lib/server/presence";
import { demoSchoolData, getSchoolData, previousPublished } from "@/lib/server/schools";
import { currentSchoolYear, MAX_PERIODS, MIN_PERIODS, newSchoolData } from "@/lib/new-school";
import { storeCarePlan } from "@/lib/server/care";
import { storeStagePlan } from "@/lib/server/stages";
import { demoBusoPlans } from "@/lib/demo";
import { getTeacherLink, listTeacherLinks } from "@/lib/server/teachers";
import { teacherChanges } from "@/lib/compare";
import { publishedMail, wishDecisionMail } from "@/lib/mail-templates";
import { listReaders, requiresApproval } from "@/lib/server/approval";
import { mailEnabled, sendMail } from "@/lib/server/mail";
import { notify } from "@/lib/server/notifications";
import { notifyNewWishes } from "@/lib/server/wish-notify";
import { takeRequestForInvitation } from "@/lib/server/account-requests";
import { applyWishes, cleanWishInput, suggestTeacher } from "@/lib/wishes";
import { dayOf, wishPeriodRefusal } from "@/lib/wish-period";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { blankTeacher } from "@/lib/school-edit";
import { nextSchoolYear, nextYearData } from "@/lib/next-year";
import type { Pin, Placement, Score } from "@/lib/types";
import { cleanScheduleInput } from "@/lib/schedule-clean";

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

export async function createSchool(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const session = await requireSession("/scholen");
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { ok: false, error: "Geef de school een naam van minstens 2 tekens." };
  const withDemo = form.get("demo") === "on";
  const demoKind = form.get("demoKind") === "buso" ? "buso" : "secundair";
  // Een eigen school: de antwoorden op de vragen bij het aanmaken (zonder antwoorden de standaard Vlaamse dag).
  const thisYear = currentSchoolYear(dayOf(new Date()));
  const periods = Number(form.get("periods") ?? 8);
  const holidaysYear = Number(form.get("holidays") ?? 0);
  const own = newSchoolData({
    periods: Number.isFinite(periods) && periods >= MIN_PERIODS && periods <= MAX_PERIODS ? periods : 8,
    wednesdayAfternoonFree: form.has("periods") ? form.get("wednesday") === "on" : true,
    classes: String(form.get("classes") ?? "").slice(0, 4000),
    roomPerClass: form.get("rooms") === "on",
    holidaysYear: holidaysYear === thisYear || holidaysYear === thisYear + 1 ? holidaysYear : null,
  });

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
    data: withDemo ? demoSchoolData(demoKind) : own,
    updatedBy: session.user.id,
  });
  // De BuSO-demo krijgt ook een paar begeleidingen en stages, zodat die pagina's iets tonen.
  if (withDemo && demoKind === "buso") {
    const plans = demoBusoPlans(dayOf(new Date()));
    await storeCarePlan(organizationId, plans.care, session.user.id);
    await storeStagePlan(organizationId, plans.stages, session.user.id);
  }
  redirect(`/scholen/${organizationId}`);
}

/**
 * Maakt een kopie van de school voor het volgende schooljaar: de gegevens (zonder de vrije dagen van dit jaar,
 * eventueel met de Vlaamse schoolvakanties van het nieuwe jaar), het logo, de pictogrammen en, als gevraagd,
 * het team met dezelfde rollen en koppelingen. Roosters en de dagelijkse werking blijven bij de oude school.
 */
export async function copySchoolForNextYear(organizationId: string, _prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Alleen wie de gegevens mag bewerken, maakt een kopie voor volgend schooljaar." };
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2) return { ok: false, error: "Geef de kopie een naam van minstens 2 tekens." };
  if (name.length > 80) return { ok: false, error: "Kies een naam van hoogstens 80 tekens." };
  const stored = await getSchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const userId = ok.session.user.id;
  const startYear = nextSchoolYear(dayOf(new Date()));

  let copyId: string;
  try {
    const org = await auth.api.createOrganization({ headers: await headers(), body: { name, slug: slugify(name) } });
    if (!org) return { ok: false, error: "De kopie kon niet aangemaakt worden." };
    copyId = org.id;
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De kopie kon niet aangemaakt worden.") };
  }

  await db.transaction(async (tx) => {
    await tx.insert(schoolData).values({
      organizationId: copyId,
      data: nextYearData(stored.data, startYear, form.get("holidays") === "on"),
      requireApproval: stored.requireApproval,
      updatedBy: userId,
    });
    const [logo] = await tx.select().from(schoolLogo).where(eq(schoolLogo.organizationId, organizationId)).limit(1);
    if (logo) await tx.insert(schoolLogo).values({ organizationId: copyId, mime: logo.mime, base64: logo.base64, updatedBy: userId });
    // Wat de school uit de bovenbalk haalde, geldt ook volgend schooljaar.
    const [pages] = await tx.select().from(schoolPagesHidden).where(eq(schoolPagesHidden.organizationId, organizationId)).limit(1);
    if (pages) await tx.insert(schoolPagesHidden).values({ organizationId: copyId, hidden: pages.hidden, updatedBy: userId });
    const [security] = await tx.select().from(schoolSecurity).where(eq(schoolSecurity.organizationId, organizationId)).limit(1);
    if (security) await tx.insert(schoolSecurity).values({ organizationId: copyId, twoFactor: security.twoFactor, updatedBy: userId });
    const [display] = await tx.select({ pictos: classDisplay.pictos }).from(classDisplay).where(eq(classDisplay.organizationId, organizationId)).limit(1);
    if (display) await tx.insert(classDisplay).values({ organizationId: copyId, pictos: display.pictos, updatedBy: userId });
    if (form.get("team") === "on") {
      const others = await tx
        .select({ userId: member.userId, role: member.role })
        .from(member)
        .where(and(eq(member.organizationId, organizationId), ne(member.userId, userId)));
      if (others.length > 0) {
        await tx.insert(member).values(others.map((m) => ({ id: randomUUID(), organizationId: copyId, userId: m.userId, role: m.role, createdAt: new Date() })));
      }
      // Koppelingen aan een naam in het rooster gaan mee (de leerkrachten houden hun id), het agenda-abonnement niet.
      const links = await tx.select({ userId: teacherLink.userId, teacherId: teacherLink.teacherId }).from(teacherLink).where(eq(teacherLink.organizationId, organizationId));
      if (links.length > 0) await tx.insert(teacherLink).values(links.map((l) => ({ organizationId: copyId, userId: l.userId, teacherId: l.teacherId })));
    }
  });
  revalidatePath("/scholen", "layout");
  redirect(`/scholen/${copyId}`);
}

/**
 * Bewaart de gegevens van een school. `expectedVersion` is de versie waarop de
 * gebruiker begon te bewerken: is die intussen veranderd, dan wordt niets overschreven.
 */
export async function saveSchoolData(
  organizationId: string,
  input: unknown,
  expectedVersion: number,
): Promise<ActionResult & { version?: number; stale?: boolean; data?: SchoolData }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  const parsed = parseSchoolData(input);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const version = await writeSchoolData(organizationId, parsed.data, expectedVersion, ok.session.user.id);
  if (version === null) {
    // De werkruimte haalt dan de nieuwe versie op en voegt beide samen (zie merge.ts).
    return { ok: false, stale: true, error: "Een collega heeft de gegevens intussen gewijzigd." };
  }
  await setEditing(organizationId, ok.session.user.id, false);
  revalidatePath(`/scholen/${organizationId}`);
  // De gegevens zoals ze bewaard zijn (na het nakijken), zodat het scherm met precies die versie verdergaat.
  return { ok: true, version, data: parsed.data };
}

/**
 * De gegevens zoals ze nu bewaard zijn, met de versie en wie ze bewaarde: om de wijzigingen van een
 * collega samen te voegen met wat je zelf aan het doen bent (zie merge.ts).
 */
export async function loadSchoolData(
  organizationId: string,
): Promise<ActionResult & { data?: SchoolData; version?: number; by?: string | null; byMe?: boolean; at?: string }> {
  const ok = await authorize(organizationId, "gegevens", "lezen");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bekijken." };
  const row = await getSchoolData(organizationId);
  if (!row) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const status = await dataStatus(organizationId);
  return { ok: true, data: row.data, version: row.version, by: status?.by ?? null, byMe: status?.byId === ok.session.user.id, at: status?.at };
}

class StaleVersion extends Error {}

/**
 * Schrijft nieuwe gegevens als de versie nog `expectedVersion` is, en bewaart de vorige versie bij
 * de geschiedenis (in dezelfde transactie). Null: een collega was sneller.
 */
async function writeSchoolData(organizationId: string, data: SchoolData, expectedVersion: number, userId: string): Promise<number | null> {
  try {
    return await db.transaction(async (tx) => {
      if (!(await archiveVersion(tx, organizationId, expectedVersion))) throw new StaleVersion();
      const updated = await tx
        .update(schoolData)
        .set({ data, version: sql`${schoolData.version} + 1`, updatedAt: new Date(), updatedBy: userId })
        .where(and(eq(schoolData.organizationId, organizationId), eq(schoolData.version, expectedVersion)))
        .returning({ version: schoolData.version });
      // Tegelijk bewaard door een collega: alles terugdraaien, ook de geschiedenis.
      if (updated.length === 0) throw new StaleVersion();
      return updated[0].version;
    });
  } catch (e) {
    if (e instanceof StaleVersion) return null;
    throw e;
  }
}

/**
 * Voegt een leerkracht toe aan de gegevens (bv. een interim die nog niet in de lijst staat) en geeft
 * haar of zijn id terug. Staat er al iemand met die naam, dan is het die. Bewaart een collega
 * tegelijk, dan probeert het opnieuw op de nieuwe versie: er gaat niets van de collega verloren.
 */
export async function addTeacher(organizationId: string, name: string): Promise<ActionResult & { id?: string }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  const clean = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (!clean || clean.length > 80) return { ok: false, error: "Geef de naam van de leerkracht (hoogstens 80 tekens)." };
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await getSchoolData(organizationId);
    if (!row) return { ok: false, error: "Deze school heeft nog geen gegevens." };
    const data = row.data;
    const same = data.teachers.find((t) => t.name.trim().toLocaleLowerCase("nl") === clean.toLocaleLowerCase("nl"));
    if (same) return { ok: true, id: same.id };
    const fresh = blankTeacher(clean);
    const version = await writeSchoolData(organizationId, { ...data, teachers: [...data.teachers, fresh] }, row.version, ok.session.user.id);
    if (version !== null) {
      revalidatePath(`/scholen/${organizationId}`, "layout");
      return { ok: true, id: fresh.id };
    }
  }
  return { ok: false, error: "Een collega wijzigde de gegevens net. Probeer opnieuw." };
}

/** Zet een vorige versie van de gegevens terug. Dat is zelf een nieuwe versie: ook terugzetten kan ongedaan. */
export async function restoreSchoolData(organizationId: string, version: number, expectedVersion: number): Promise<ActionResult & { version?: number }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  if (!Number.isInteger(version) || !Number.isInteger(expectedVersion)) return { ok: false, error: "Deze versie bestaat niet." };
  const old = await getDataVersion(organizationId, version);
  if (!old) return { ok: false, error: "Deze versie bestaat niet (meer)." };
  const parsed = parseSchoolData(old);
  if (!parsed.ok) return { ok: false, error: `Deze versie past niet meer bij Roostr: ${parsed.error}` };
  const next = await writeSchoolData(organizationId, parsed.data, expectedVersion, ok.session.user.id);
  if (next === null) return { ok: false, error: "De gegevens zijn intussen gewijzigd. Herlaad de pagina en probeer het opnieuw." };
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true, version: next };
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
  // Wat de browser stuurt, eerst nakijken: een kapot rooster zou anders bij elke collega mislopen.
  const clean = cleanScheduleInput(input);
  if (!clean.ok) return { ok: false, error: clean.error };
  const name = (typeof input.name === "string" ? input.name : "").trim().slice(0, 80) || "Naamloze versie";
  const dataVersion = Number.isInteger(input.dataVersion) && input.dataVersion >= 0 ? input.dataVersion : 0;
  const id = randomUUID();
  await db.insert(schedule).values({
    id,
    organizationId: input.organizationId,
    name,
    ...clean.value,
    dataVersion,
    createdBy: ok.session.user.id,
  });
  revalidatePath(`/scholen/${input.organizationId}`);
  return { ok: true, id };
}

/**
 * Publiceert één versie; de vorige gepubliceerde versie maakt plaats. Vraagt de
 * school om goedkeuring, dan kan alleen een goedgekeurde versie gepubliceerd worden.
 */
export async function publishSchedule(organizationId: string, scheduleId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen roosters publiceren." };
  const rows = await db
    .select({ status: schedule.status, name: schedule.name, placements: schedule.placements })
    .from(schedule)
    .where(and(eq(schedule.organizationId, organizationId), eq(schedule.id, scheduleId)))
    .limit(1);
  const target = rows[0];
  if (!target) return { ok: false, error: "Deze versie bestaat niet meer." };
  if (target.status === "gepubliceerd") return { ok: true };
  const blocker = publishBlocker(target.status, await requiresApproval(organizationId));
  if (blocker) return { ok: false, error: blocker };

  await db.transaction(async (tx) => {
    // De vervangen versie houdt haar goedkeuring, als ze die had.
    await tx
      .update(schedule)
      .set({ status: sql`case when ${schedule.approvedAt} is null then 'concept' else 'goedgekeurd' end` })
      .where(and(eq(schedule.organizationId, organizationId), eq(schedule.status, "gepubliceerd"), ne(schedule.id, scheduleId)));
    await tx
      .update(schedule)
      .set({ status: "gepubliceerd", validFrom: null })
      .where(and(eq(schedule.organizationId, organizationId), eq(schedule.id, scheduleId)));
    await tx.insert(scheduleComment).values({
      id: randomUUID(),
      scheduleId,
      organizationId,
      userId: ok.session.user.id,
      kind: "gepubliceerd",
    });
  });
  // Tegenover het vorige gepubliceerde rooster: wat er voor elke leerkracht verandert.
  notifyReaders(organizationId, ok.session.user.id, ok.membership.schoolName, target.placements, () => previousPublished(organizationId, scheduleId), null);
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true };
}

/**
 * Mailt iedereen van de school (behalve wie publiceert) dat er een nieuw rooster is. Wie als leerkracht
 * gekoppeld is, leest erin wat er voor haar of hem verandert tegenover `base`. Na het antwoord: een school
 * met honderd leerkrachten mag het publiceren niet vertragen.
 */
function notifyReaders(
  organizationId: string,
  publisherId: string,
  schoolName: string,
  placements: Placement[],
  base: () => Promise<{ placements: Placement[] } | null>,
  from: string | null,
) {
  after(async () => {
    const origin = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
    const readers = (await listReaders(organizationId)).filter((r) => r.userId !== publisherId);
    // Een melding in Roostr voor iedereen, ook zonder mailserver; bovenaan het rooster staat wat er voor hen verandert.
    await notify(
      organizationId,
      readers.map((r) => r.userId),
      {
        kind: "rooster",
        text: from ? `Vanaf ${from} geldt een nieuw rooster. Bij Mijn rooster zie je wat er voor jou verandert.` : "Er is een nieuw rooster gepubliceerd. Bij Mijn rooster zie je wat er voor jou verandert.",
        href: `/scholen/${organizationId}`,
      },
    );
    if (!mailEnabled()) return;
    const [previous, stored, links] = await Promise.all([base(), getSchoolData(organizationId), listTeacherLinks(organizationId)]);
    const teacherOf = new Map(links.map((l) => [l.userId, l.teacherId]));
    const changesFor = (userId: string) => {
      const teacherId = teacherOf.get(userId);
      if (!previous || !stored || !teacherId || !stored.data.teachers.some((t) => t.id === teacherId)) return null;
      return teacherChanges(stored.data, previous.placements, placements, teacherId).map((c) => c.text);
    };
    for (const reader of readers) {
      try {
        await sendMail(reader.email, publishedMail({ name: reader.name, schoolName, url: `${origin}/scholen/${organizationId}`, changes: changesFor(reader.userId), from }));
      } catch (e) {
        console.error("Een leerkracht verwittigen over het nieuwe rooster lukte niet:", e);
      }
    }
  });
}

/**
 * Plant een versie als nieuw rooster vanaf een latere datum (een roosterwissel). Tot dan blijft het
 * gepubliceerde rooster gelden; op die dag neemt deze versie vanzelf over. Er is hoogstens één geplande versie.
 */
export async function planSchedule(organizationId: string, scheduleId: string, validFrom: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen roosters publiceren." };
  if (!parseIsoDate(validFrom)) return { ok: false, error: "Kies een geldige datum." };
  const today = dayOf(new Date());
  if (validFrom <= today) return { ok: false, error: "Kies een datum na vandaag. Moet het rooster vandaag al gelden? Publiceer het dan meteen." };
  const all = await db
    .select({ id: schedule.id, status: schedule.status, placements: schedule.placements })
    .from(schedule)
    .where(eq(schedule.organizationId, organizationId));
  const target = all.find((s) => s.id === scheduleId);
  if (!target) return { ok: false, error: "Deze versie bestaat niet meer." };
  const current = all.find((s) => s.status === "gepubliceerd");
  if (!current) return { ok: false, error: "Er is nog geen gepubliceerd rooster. Publiceer deze versie dan meteen." };
  if (!plannable(target.status, await requiresApproval(organizationId))) {
    return { ok: false, error: publishBlocker(target.status, await requiresApproval(organizationId)) ?? "Deze versie kan niet gepland worden." };
  }
  await db.transaction(async (tx) => {
    // Een eerder geplande versie wordt weer een gewone versie.
    await tx
      .update(schedule)
      .set({ status: sql`case when ${schedule.approvedAt} is null then 'concept' else 'goedgekeurd' end`, validFrom: null })
      .where(and(eq(schedule.organizationId, organizationId), eq(schedule.status, "gepland")));
    await tx.update(schedule).set({ status: "gepland", validFrom }).where(and(eq(schedule.organizationId, organizationId), eq(schedule.id, scheduleId)));
    await tx.insert(scheduleComment).values({ id: randomUUID(), scheduleId, organizationId, userId: ok.session.user.id, kind: "gepland", body: `vanaf ${longDate(validFrom)}` });
  });
  notifyReaders(organizationId, ok.session.user.id, ok.membership.schoolName, target.placements, async () => current, longDate(validFrom));
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}

/** Zet de planning van een geplande versie stop: ze wordt weer een gewone versie. */
export async function unplanSchedule(organizationId: string, scheduleId: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "publiceren");
  if (!ok) return { ok: false, error: "Je mag in deze school geen roosters publiceren." };
  const changed = await db
    .update(schedule)
    .set({ status: sql`case when ${schedule.approvedAt} is null then 'concept' else 'goedgekeurd' end`, validFrom: null })
    .where(and(eq(schedule.organizationId, organizationId), eq(schedule.id, scheduleId), eq(schedule.status, "gepland")))
    .returning({ id: schedule.id });
  if (changed.length > 0) {
    await db.insert(scheduleComment).values({ id: randomUUID(), scheduleId, organizationId, userId: ok.session.user.id, kind: "niet_gepland" });
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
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
  const gone = await db
    .select({ userId: member.userId })
    .from(member)
    .where(and(eq(member.id, memberId), eq(member.organizationId, organizationId)))
    .limit(1);
  try {
    await auth.api.removeMember({ headers: await headers(), body: { memberIdOrEmail: memberId, organizationId } });
  } catch (e) {
    return { ok: false, error: errorMessage(e, "Deze collega kon niet verwijderd worden.") };
  }
  // Wie de school verlaat, is ook niet langer aan een leerkracht gekoppeld.
  if (gone[0]) {
    await db.delete(teacherLink).where(and(eq(teacherLink.organizationId, organizationId), eq(teacherLink.userId, gone[0].userId)));
  }
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true };
}

export async function acceptInvitation(invitationId: string): Promise<ActionResult> {
  const session = await requireSession(`/uitnodiging/${invitationId}`);
  let organizationId: string | undefined;
  try {
    const result = await auth.api.acceptInvitation({ headers: await headers(), body: { invitationId } });
    organizationId = result?.invitation.organizationId;
  } catch (e) {
    return { ok: false, error: errorMessage(e, "De uitnodiging kon niet aanvaard worden.") };
  }
  if (organizationId) {
    // Kwam de uitnodiging uit een aanvraag via de wenslink, dan is duidelijk welke leerkracht het is.
    const request = await takeRequestForInvitation(invitationId);
    if (request) await db.insert(teacherLink).values({ organizationId, userId: session.user.id, teacherId: request.teacherId }).onConflictDoNothing();
    else await linkByName(organizationId, session.user.id, session.user.name);
  }
  redirect(organizationId ? `/scholen/${organizationId}` : "/scholen");
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}

// ── Leerkrachten en hun account ─────────────────────────────────────────────

/**
 * Een nieuw lid met dezelfde naam als precies één leerkracht uit de gegevens wordt
 * meteen aan die leerkracht gekoppeld. De roostermaker kan dat op de teampagina aanpassen.
 */
async function linkByName(organizationId: string, userId: string, name: string) {
  const stored = await getSchoolData(organizationId);
  const teacherId = stored && suggestTeacher(name, stored.data.teachers);
  if (!teacherId) return;
  // Is die leerkracht al aan iemand gekoppeld, dan blijft dat zo.
  await db.insert(teacherLink).values({ organizationId, userId, teacherId }).onConflictDoNothing();
}

/** Koppelt een lid aan een leerkracht uit de gegevens (of haalt de koppeling weg met null). */
export async function linkTeacher(organizationId: string, memberId: string, teacherId: string | null): Promise<ActionResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag in deze school geen leerkrachten koppelen." };
  const rows = await db
    .select({ userId: member.userId })
    .from(member)
    .where(and(eq(member.id, memberId), eq(member.organizationId, organizationId)))
    .limit(1);
  if (rows.length === 0) return { ok: false, error: "Dit lid hoort niet bij deze school." };
  const userId = rows[0].userId;

  if (teacherId === null) {
    await db.delete(teacherLink).where(and(eq(teacherLink.organizationId, organizationId), eq(teacherLink.userId, userId)));
  } else {
    const stored = await getSchoolData(organizationId);
    if (!stored?.data.teachers.some((t) => t.id === teacherId)) {
      return { ok: false, error: "Deze leerkracht staat niet in de gegevens van de school." };
    }
    await db.transaction(async (tx) => {
      // Een leerkracht hoort bij één account: een eerdere koppeling vervalt.
      await tx.delete(teacherLink).where(and(eq(teacherLink.organizationId, organizationId), eq(teacherLink.teacherId, teacherId)));
      await tx.delete(teacherLink).where(and(eq(teacherLink.organizationId, organizationId), eq(teacherLink.userId, userId)));
      await tx.insert(teacherLink).values({ organizationId, userId, teacherId });
    });
  }
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}

/** Een leerkracht geeft zelf door wanneer hij of zij niet kan of liever geen les heeft. */
export async function submitWishes(organizationId: string, input: unknown): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je hoort niet bij deze school." };
  const teacherId = await getTeacherLink(organizationId, ok.session.user.id);
  const stored = await getSchoolData(organizationId);
  if (!teacherId || !stored?.data.teachers.some((t) => t.id === teacherId)) {
    return { ok: false, error: "Je account is nog niet gekoppeld aan een leerkracht. Vraag het aan de roostermaker." };
  }
  // Buiten de periode die de roostermaker koos, kan een leerkracht niets doorgeven.
  const period = stored.wishFrom && stored.wishUntil ? { from: stored.wishFrom, until: stored.wishUntil } : null;
  const refusal = wishPeriodRefusal(period, dayOf(new Date()));
  if (refusal) return { ok: false, error: refusal };
  const clean = cleanWishInput(stored.data.grid, input);
  if (!clean.ok) return { ok: false, error: clean.error };

  const replaced = await db.transaction(async (tx) => {
    // Wat nog niet bekeken was, wordt vervangen door de nieuwe versie.
    const old = await tx
      .delete(wishRequest)
      .where(and(eq(wishRequest.organizationId, organizationId), eq(wishRequest.teacherId, teacherId), eq(wishRequest.status, "nieuw")))
      .returning({ id: wishRequest.id });
    await tx.insert(wishRequest).values({
      id: randomUUID(),
      organizationId,
      teacherId,
      userId: ok.session.user.id,
      unavailable: clean.value.unavailable,
      wishes: clean.value.wishes,
      note: clean.value.note,
    });
    return old.length > 0;
  });
  const teacherName = stored.data.teachers.find((t) => t.id === teacherId)?.name ?? "";
  await notifyNewWishes(organizationId, { teacherName, byUserId: ok.session.user.id, viaLink: false, replaced });
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true };
}

/**
 * De roostermaker neemt doorgegeven wensen over in de gegevens, of niet. Bij
 * overnemen komen de nieuwe gegevens en hun versie terug, zodat het scherm verder kan.
 */
export async function handleWishRequest(
  organizationId: string,
  requestId: string,
  accept: boolean,
  expectedVersion: number,
): Promise<ActionResult & { data?: SchoolData; version?: number }> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok) return { ok: false, error: "Je mag de gegevens van deze school niet bewerken." };
  const rows = await db
    .select()
    .from(wishRequest)
    .where(and(eq(wishRequest.id, requestId), eq(wishRequest.organizationId, organizationId), eq(wishRequest.status, "nieuw")))
    .limit(1);
  const request = rows[0];
  if (!request) return { ok: false, error: "Deze wensen zijn intussen al behandeld of ingetrokken." };
  const handled = { handledAt: new Date(), handledBy: ok.session.user.id };

  if (!accept) {
    await db.update(wishRequest).set({ status: "geweigerd", ...handled }).where(eq(wishRequest.id, requestId));
    await tellTeacher(organizationId, ok.membership.schoolName, request.userId, false);
    revalidatePath(`/scholen/${organizationId}`);
    return { ok: true };
  }

  const stored = await getSchoolData(organizationId);
  const next = stored && applyWishes(stored.data, request.teacherId, request);
  if (!stored || !next) return { ok: false, error: "Deze leerkracht staat niet meer in de gegevens van de school." };
  const parsed = parseSchoolData(next);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const version = await db.transaction(async (tx) => {
    await archiveVersion(tx, organizationId, expectedVersion);
    const updated = await tx
      .update(schoolData)
      .set({ data: parsed.data, version: sql`${schoolData.version} + 1`, updatedAt: new Date(), updatedBy: ok.session.user.id })
      .where(and(eq(schoolData.organizationId, organizationId), eq(schoolData.version, expectedVersion)))
      .returning({ version: schoolData.version });
    if (updated.length === 0) return null;
    await tx.update(wishRequest).set({ status: "overgenomen", ...handled }).where(eq(wishRequest.id, requestId));
    return updated[0].version;
  });
  if (version === null) {
    return { ok: false, error: "De gegevens zijn intussen gewijzigd. Herlaad de pagina en probeer het opnieuw." };
  }
  await tellTeacher(organizationId, ok.membership.schoolName, request.userId, true);
  revalidatePath(`/scholen/${organizationId}`);
  return { ok: true, data: parsed.data, version };
}

/** Laat de leerkracht per e-mail weten wat er met de wensen gebeurd is (als er een mailserver is). */
async function tellTeacher(organizationId: string, schoolName: string, userId: string | null, accepted: boolean) {
  if (!userId) return;
  await notify(organizationId, [userId], {
    kind: "wensen",
    text: accepted ? "De roostermaker heeft je wensen overgenomen in de gegevens." : "De roostermaker heeft je wensen niet overgenomen. Bij Mijn rooster zie je wat je doorgaf.",
    href: `/scholen/${organizationId}`,
  });
  if (!mailEnabled()) return;
  try {
    const rows = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, userId)).limit(1);
    if (!rows[0]) return;
    const origin = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
    await sendMail(rows[0].email, wishDecisionMail({ name: rows[0].name, schoolName, accepted, url: `${origin}/scholen/${organizationId}` }));
  } catch (e) {
    // De beslissing is genomen; ze mislukt niet omdat de mailserver hapert.
    console.error("De leerkracht verwittigen per e-mail lukte niet:", e);
  }
}
