import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { DutyPlanner } from "@/components/DutyPlanner";
import { TopBar } from "@/components/TopBar";
import { can } from "@/lib/permissions";
import { getDutyPlan } from "@/lib/server/duties";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";

export const metadata: Metadata = { title: "Toezichten · Roostr" };

export default function DutiesPage({ params }: PageProps<"/scholen/[id]/toezichten">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Duties params={params} />
    </Suspense>
  );
}

async function Duties({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/toezichten`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };
  const published = (await listSchedules(id)).find((s) => s.status === "gepubliceerd") ?? null;
  const plan = await getDutyPlan(id);
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="toezichten" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0">
        <DutyPlanner
          organizationId={id}
          school={school}
          placements={published?.placements ?? []}
          published={published ? { name: published.name } : null}
          initial={plan}
          canEdit={can(membership.role, "gegevens", "bewerken")}
          myTeacherId={myTeacherId}
        />
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
