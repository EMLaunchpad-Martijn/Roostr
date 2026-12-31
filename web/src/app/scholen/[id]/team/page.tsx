import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import { canLeave } from "@/lib/account";
import { auth } from "@/lib/auth";
import { can, invitableRoles, isAdmin } from "@/lib/permissions";
import { getSchoolLogo } from "@/lib/server/logo";
import { getPublicTimetable } from "@/lib/server/public-timetable";
import { getSchoolData } from "@/lib/server/schools";
import { mailEnabled } from "@/lib/server/mail";
import { listTeacherLinks, listWishRequestDates } from "@/lib/server/teachers";
import { listWishLinks } from "@/lib/server/wish-links";
import { listAccountRequests } from "@/lib/server/account-requests";
import { nextSchoolYear, nextYearName, schoolYearLabel } from "@/lib/next-year";
import { dayOf, wishProgress } from "@/lib/wish-period";
import { getMembership, requireSession } from "@/lib/server/session";
import { ApprovalSetting } from "./ApprovalSetting";
import { LogoSetting } from "./LogoSetting";
import { PagesSetting } from "./PagesSetting";
import { TwoFactorSetting } from "./TwoFactorSetting";
import { getTwoFactorPolicy, memberTwoFactor } from "@/lib/server/security";
import { getHiddenPages } from "@/lib/server/school-pages";
import { NextYearCopy } from "./NextYearCopy";
import { BackupDownload } from "./BackupDownload";
import { backupAgeText } from "@/lib/backup";
import { PublicTimetableLink } from "./PublicTimetableLink";
import { SchoolSettings } from "./SchoolSettings";
import { TeamInvite } from "./TeamInvite";
import { TeamManager } from "./TeamManager";
import { WishLinks } from "./WishLinks";
import { WishPeriodSetting } from "./WishPeriodSetting";

export const metadata: Metadata = { title: "Team · Roostr" };

export default function TeamPage({ params }: PageProps<"/scholen/[id]/team">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Team params={params} />
    </Suspense>
  );
}

async function Team({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/team`);
  const membership = await getMembership(id, session.user.id);
  if (!membership) notFound();

  const h = await headers();
  const org = await auth.api.getFullOrganization({ headers: h, query: { organizationId: id } });
  if (!org) notFound();

  const allowedRoles = invitableRoles(membership.role);
  const stored = await getSchoolData(id);
  const teachers = (stored?.data.teachers ?? []).map((t) => ({ id: t.id, name: t.name }));
  const linkOf = new Map((await listTeacherLinks(id)).map((l) => [l.userId, l.teacherId]));
  // Wie de gegevens bewerkt, kiest de periode voor wensen en ziet wie al iets doorgaf.
  const canLink = can(membership.role, "gegevens", "bewerken");
  const wishPeriod = stored?.wishFrom && stored.wishUntil ? { from: stored.wishFrom, until: stored.wishUntil } : null;
  // Wie een account of een wenslink heeft, kan zelf wensen doorgeven.
  const wishLinks = canLink ? await listWishLinks(id) : [];
  const canWish = new Set([...linkOf.values(), ...wishLinks.map((l) => l.teacherId)]);
  const progress = canLink
    ? wishProgress(
        wishPeriod,
        teachers.filter((t) => canWish.has(t.id)).map((t) => ({ teacherId: t.id, name: t.name })),
        await listWishRequestDates(id),
      )
    : null;
  const origin = process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="team" />
      <main id="inhoud" className="mx-auto w-full max-w-4xl p-6">
        <h1 className="text-3xl font-semibold tracking-tight">Team</h1>
        <p className="mt-2 max-w-prose text-ink-soft">
          Iedereen die aan het rooster van {membership.schoolName} meewerkt of het mag bekijken.
        </p>
        <TeamManager
          organizationId={id}
          origin={origin}
          myMemberId={membership.memberId}
          invitableRoles={allowedRoles}
          isAdmin={isAdmin(membership.role)}
          canLink={canLink}
          teachers={teachers}
          mailEnabled={mailEnabled()}
          members={org.members.map((m) => {
            const teacherId = linkOf.get(m.userId);
            return {
              id: m.id,
              name: m.user.name,
              email: m.user.email,
              role: m.role,
              // Een koppeling naar een leerkracht die intussen verwijderd is, telt niet meer.
              teacherId: teacherId && teachers.some((t) => t.id === teacherId) ? teacherId : null,
            };
          })}
          invitations={org.invitations
            .filter((i) => i.status === "pending")
            .map((i) => ({ id: i.id, email: i.email, role: i.role ?? "leerkracht" }))}
        />
        {canLink && allowedRoles.includes("leerkracht") && (
          <TeamInvite
            organizationId={id}
            teachers={teachers.map((t) => ({ ...t, hasAccount: [...linkOf.values()].includes(t.id) }))}
            mailEnabled={mailEnabled()}
            memberEmails={org.members.map((m) => m.user.email)}
          />
        )}
        {progress && (
          <WishPeriodSetting organizationId={id} period={wishPeriod} today={dayOf(new Date())} progress={progress} mailEnabled={mailEnabled()} />
        )}
        {canLink && (
          <WishLinks
            organizationId={id}
            teachers={teachers.map((t) => ({ ...t, hasAccount: [...linkOf.values()].includes(t.id) }))}
            initial={wishLinks}
            requests={(await listAccountRequests(id)).map((r) => ({ teacherId: r.teacherId, email: r.email, status: r.status, expired: r.invitationExpired }))}
          />
        )}
        {can(membership.role, "rooster", "berekenen") || can(membership.role, "rooster", "goedkeuren") ? (
          <ApprovalSetting
            organizationId={id}
            value={stored?.requireApproval ?? false}
            isAdmin={isAdmin(membership.role)}
            approvers={org.members.filter((m) => can(m.role, "rooster", "goedkeuren")).map((m) => m.user.name)}
          />
        ) : null}
        {can(membership.role, "rooster", "publiceren") && (
          <PublicTimetableLink
            organizationId={id}
            initial={await getPublicTimetable(id)}
            classes={[...(stored?.data.classes ?? [])].sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true })).map((c) => ({ id: c.id, name: c.name }))}
          />
        )}
        {isAdmin(membership.role) && <LogoSetting organizationId={id} schoolName={membership.schoolName} logo={await getSchoolLogo(id)} />}
        {isAdmin(membership.role) && <PagesSetting organizationId={id} hidden={await getHiddenPages(id)} />}
        {isAdmin(membership.role) && <TwoFactorSetting organizationId={id} policy={await getTwoFactorPolicy(id)} members={await memberTwoFactor(id)} />}
        {canLink && stored && (
          <NextYearCopy
            organizationId={id}
            defaultName={nextYearName(membership.schoolName, nextSchoolYear(dayOf(new Date())))}
            yearLabel={schoolYearLabel(nextSchoolYear(dayOf(new Date())))}
            members={org.members.length - 1}
          />
        )}
        {isAdmin(membership.role) && stored && <BackupDownload organizationId={id} last={backupAgeText(stored.backupAt, new Date())} />}
        <SchoolSettings
          organizationId={id}
          schoolName={membership.schoolName}
          isAdmin={isAdmin(membership.role)}
          canLeave={canLeave({
            admin: isAdmin(membership.role),
            otherMembers: org.members.length - 1,
            otherAdmins: org.members.filter((m) => m.userId !== session.user.id && isAdmin(m.role)).length,
          })}
          otherMembers={org.members.length - 1}
        />
      </main>
      <PoweredBy />
    </>
  );
}
