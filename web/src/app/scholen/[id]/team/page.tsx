import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import { auth } from "@/lib/auth";
import { invitableRoles, isAdmin } from "@/lib/permissions";
import { getMembership, requireSession } from "@/lib/server/session";
import { TeamManager } from "./TeamManager";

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
  const origin = process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="team" />
      <main className="mx-auto w-full max-w-4xl p-6">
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
          members={org.members.map((m) => ({ id: m.id, name: m.user.name, email: m.user.email, role: m.role }))}
          invitations={org.invitations
            .filter((i) => i.status === "pending")
            .map((i) => ({ id: i.id, email: i.email, role: i.role ?? "leerkracht" }))}
        />
      </main>
      <PoweredBy />
    </>
  );
}
