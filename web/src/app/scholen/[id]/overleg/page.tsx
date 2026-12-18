import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { MeetingPlanner } from "@/components/MeetingPlanner";
import { TopBar } from "@/components/TopBar";
import { pruneCarePlan } from "@/lib/care";
import { pruneMeetingPlan } from "@/lib/meetings";
import { can } from "@/lib/permissions";
import { getCarePlan } from "@/lib/server/care";
import { getMeetingPlan } from "@/lib/server/meetings";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";

export const metadata: Metadata = { title: "Overleg · Roostr" };

export default function MeetingsPage({ params }: PageProps<"/scholen/[id]/overleg">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Meetings params={params} />
    </Suspense>
  );
}

async function Meetings({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/overleg`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };
  const published = (await listSchedules(id)).find((s) => s.status === "gepubliceerd") ?? null;
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;
  const canEdit = can(membership.role, "gegevens", "bewerken");
  // De begeleiding telt mee om te zien wie vrij is; alleen wie plant krijgt ze (zonder ze te tonen).
  const care = canEdit ? pruneCarePlan(school, await getCarePlan(id)) : null;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="overleg" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0">
        <MeetingPlanner
          organizationId={id}
          school={school}
          placements={published?.placements ?? []}
          published={published ? { name: published.name } : null}
          care={care}
          initial={pruneMeetingPlan(school, await getMeetingPlan(id))}
          canEdit={canEdit}
          myTeacherId={myTeacherId}
        />
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
