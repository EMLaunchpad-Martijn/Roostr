import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { CouncilPlanner } from "@/components/CouncilPlanner";
import { TopBar } from "@/components/TopBar";
import { pruneCouncilPlan } from "@/lib/councils";
import { can } from "@/lib/permissions";
import { getCouncilPlan } from "@/lib/server/councils";
import { getSchoolData } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";

export const metadata: Metadata = { title: "Klassenraden · Roostr" };

export default function CouncilsPage({ params }: PageProps<"/scholen/[id]/klassenraden">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Councils params={params} />
    </Suspense>
  );
}

async function Councils({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/klassenraden`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };
  const plan = pruneCouncilPlan(school, await getCouncilPlan(id));
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="klassenraden" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0">
        <CouncilPlanner
          organizationId={id}
          school={school}
          initial={plan}
          canEdit={can(membership.role, "rooster", "publiceren")}
          myTeacherId={myTeacherId}
        />
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
