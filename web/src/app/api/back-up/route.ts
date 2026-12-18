// Back-up van een school: GET ?school= downloadt alles van die school (alleen een beheerder),
// POST met een back-up als JSON zet ze terug in een nieuwe school (wie terugzet, wordt er beheerder).
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { organization, schoolData } from "@/db/schema";
import { auth } from "@/lib/auth";
import { backupFileName, backupSummary, MAX_BACKUP_BYTES, readBackup } from "@/lib/backup";
import { dutchError } from "@/lib/errors";
import { isAdmin } from "@/lib/permissions";
import { buildBackup, restoreBackupInto } from "@/lib/server/backup";
import { getMembership, getSession } from "@/lib/server/session";
import { dayOf } from "@/lib/wish-period";

const noStore = { "cache-control": "no-store" };
const refuse = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: noStore });

export async function GET(request: Request) {
  const school = new URL(request.url).searchParams.get("school") ?? "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(school)) return refuse("Onbekende school.", 404);
  const session = await getSession();
  if (!session) return refuse("Meld je eerst aan.", 401);
  const membership = await getMembership(school, session.user.id);
  if (!membership || !isAdmin(membership.role)) return refuse("Alleen een beheerder downloadt een back-up.", 403);
  const backup = await buildBackup(school);
  if (!backup) return refuse("Deze school heeft nog geen gegevens.", 404);
  // Om te tonen wanneer de laatste back-up was (en de herinnering op een gratis server uit te zetten).
  await db.update(schoolData).set({ backupAt: new Date() }).where(eq(schoolData.organizationId, school));
  return new Response(JSON.stringify(backup), {
    headers: {
      ...noStore,
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${backupFileName(backup.school.name, dayOf(new Date()))}"`,
    },
  });
}

/** Alleen vanaf Roostr zelf, met JSON: een andere site kan zo niets terugzetten op naam van een aangemelde gebruiker. */
function sameSite(request: Request): boolean {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return false;
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin || origin === process.env.BETTER_AUTH_URL;
}

function slugify(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${base || "school"}-${crypto.randomUUID().slice(0, 6)}`;
}

export async function POST(request: Request) {
  if (!sameSite(request)) return refuse("Dit kan alleen vanuit Roostr.", 403);
  const session = await getSession();
  if (!session) return refuse("Meld je eerst aan.", 401);
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BACKUP_BYTES) return refuse("Dit bestand is te groot voor een back-up van Roostr.", 413);
  const text = await request.text();
  const read = readBackup(text);
  if (!read.ok) return refuse(read.error, 400);

  const asked = (new URL(request.url).searchParams.get("naam") ?? "").trim();
  const name = (asked || read.backup.school.name).slice(0, 80);
  if (name.length < 2) return refuse("Geef de school een naam van minstens 2 tekens.", 400);

  let organizationId: string;
  try {
    const org = await auth.api.createOrganization({ headers: await headers(), body: { name, slug: slugify(name) } });
    if (!org) return refuse("De school kon niet aangemaakt worden.", 500);
    organizationId = org.id;
  } catch (e) {
    const body = e && typeof e === "object" && "body" in e ? (e as { body?: { code?: string } }).body : undefined;
    return refuse(dutchError(body?.code, "De school kon niet aangemaakt worden."), 400);
  }

  let invite: Awaited<ReturnType<typeof restoreBackupInto>>["invite"];
  try {
    ({ invite } = await restoreBackupInto(organizationId, read.backup, session.user.id));
  } catch (e) {
    // Geen halve school laten staan.
    await db.delete(organization).where(eq(organization.id, organizationId));
    console.error("Terugzetten mislukt", e);
    return refuse("De back-up kon niet teruggezet worden. Er is niets veranderd.", 500);
  }
  // Wie hier nog geen account heeft, krijgt opnieuw een uitnodiging met dezelfde rol (te zien bij Team).
  let invited = 0;
  for (const person of invite) {
    try {
      await auth.api.createInvitation({ headers: await headers(), body: { email: person.email, role: person.role, organizationId } });
      invited++;
    } catch {
      // Bv. al uitgenodigd: de beheerder kan het bij Team nog eens proberen.
    }
  }
  revalidatePath("/scholen", "layout");
  return Response.json(
    { ok: true, organizationId, name, summary: backupSummary(read.backup), dropped: read.dropped, invited },
    { headers: noStore },
  );
}
