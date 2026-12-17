import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { invitation, organization } from "@/db/schema";
import { roleLabels, type RoleName } from "@/lib/permissions";
import { requireSession } from "@/lib/server/session";
import { AcceptButton } from "./AcceptButton";

export const metadata: Metadata = { title: "Uitnodiging · Roostr" };

export default function InvitationPage({ params }: PageProps<"/uitnodiging/[id]">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-paper px-6 py-16">
      <div className="w-full max-w-md">
        <Image src="/roostr-logo.png" alt="Roostr" width={240} height={161} priority className="mb-10 h-auto w-36" />
        <Suspense fallback={null}>
          <Invitation params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function Invitation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/uitnodiging/${id}`);
  const rows = await db
    .select({ email: invitation.email, role: invitation.role, status: invitation.status, expiresAt: invitation.expiresAt, school: organization.name })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .where(eq(invitation.id, id))
    .limit(1);
  const invite = rows[0];

  // Alleen de uitgenodigde zelf krijgt details te zien.
  const forMe = invite && invite.email.toLowerCase() === session.user.email.toLowerCase();
  if (!invite || !forMe || invite.status !== "pending" || invite.expiresAt < new Date()) {
    return (
      <>
        <h1 className="text-3xl font-semibold tracking-tight">Deze uitnodiging werkt niet</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">
          Ze is verlopen, al gebruikt of bedoeld voor een ander e-mailadres. Je bent aangemeld als {session.user.email}.
          Vraag je collega om een nieuwe uitnodiging voor dit adres.
        </p>
        <Link href="/scholen" className="mt-6 inline-block font-medium underline underline-offset-2">
          Naar mijn scholen
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Werk mee aan het rooster van {invite.school}</h1>
      <p className="mt-4 leading-relaxed text-ink-soft">
        Je bent uitgenodigd als {(roleLabels[invite.role as RoleName] ?? invite.role ?? "lid").toLowerCase()}.
      </p>
      <AcceptButton invitationId={id} />
    </>
  );
}
