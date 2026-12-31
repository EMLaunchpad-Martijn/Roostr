"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { dutchError } from "@/lib/errors";
import { invitableRoles } from "@/lib/permissions";
import { linkInvitationToTeacher } from "@/lib/server/account-requests";
import { authorize } from "@/lib/server/authorize";
import { getSchoolData } from "@/lib/server/schools";
import { listTeacherLinks } from "@/lib/server/teachers";
import { MAX_TEAM_LIST } from "@/lib/team-list";
import type { ActionResult } from "./actions";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type TeamInviteResult = ActionResult & { invited?: number; failed?: { email: string; error: string }[] };

/**
 * Nodigt een hele lijst collega's in één keer uit als leerkracht. Wie bij een leerkracht uit de gegevens hoort,
 * wordt bij het aanvaarden meteen aan die leerkracht gekoppeld (ook als de naam van het account anders is).
 */
export async function inviteTeam(organizationId: string, people: { email: string; teacherId: string | null }[]): Promise<TeamInviteResult> {
  const ok = await authorize(organizationId, "gegevens", "bewerken");
  if (!ok || !invitableRoles(ok.membership.role).includes("leerkracht")) return { ok: false, error: "Je mag geen leerkrachten uitnodigen." };
  if (people.length === 0) return { ok: false, error: "Er staat niemand in de lijst." };
  if (people.length > MAX_TEAM_LIST) return { ok: false, error: `Nodig hoogstens ${MAX_TEAM_LIST} collega's in één keer uit.` };
  const stored = await getSchoolData(organizationId);
  const teacherIds = new Set(stored?.data.teachers.map((t) => t.id) ?? []);
  const linked = new Set((await listTeacherLinks(organizationId)).map((l) => l.teacherId));
  const h = await headers();
  const used = new Set<string>();
  const failed: { email: string; error: string }[] = [];
  let invited = 0;
  for (const person of people) {
    const email = person.email.trim().toLowerCase();
    if (!EMAIL.test(email)) {
      failed.push({ email, error: "Dat e-mailadres klopt niet." });
      continue;
    }
    // Een leerkracht hoort bij één account: een bestaande koppeling of een dubbele keuze telt niet.
    const teacherId =
      person.teacherId && teacherIds.has(person.teacherId) && !linked.has(person.teacherId) && !used.has(person.teacherId)
        ? person.teacherId
        : null;
    try {
      const invitation = await auth.api.createInvitation({
        headers: h,
        body: { email, role: "leerkracht", organizationId, resend: true },
      });
      if (!invitation?.id) throw new Error("geen uitnodiging");
      if (teacherId) {
        used.add(teacherId);
        await linkInvitationToTeacher(organizationId, teacherId, email, invitation.id);
      }
      invited++;
    } catch (e) {
      const body = e && typeof e === "object" && "body" in e ? (e as { body?: { code?: string } }).body : undefined;
      failed.push({ email, error: dutchError(body?.code, "De uitnodiging kon niet gemaakt worden.") });
    }
  }
  revalidatePath(`/scholen/${organizationId}/team`);
  return { ok: true, invited, failed };
}
