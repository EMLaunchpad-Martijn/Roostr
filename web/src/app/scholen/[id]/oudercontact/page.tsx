import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { ParentEveningPlanner } from "@/components/ParentEveningPlanner";
import { TopBar } from "@/components/TopBar";
import { onlyTeacher, pruneParentEvening } from "@/lib/parent-evening";
import { can } from "@/lib/permissions";
import { getParentEvening } from "@/lib/server/parent-evening";
import { getSchoolData } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";

export const metadata: Metadata = { title: "Oudercontact · Roostr" };

export default function ParentEveningPage({ params }: PageProps<"/scholen/[id]/oudercontact">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <ParentEveningView params={params} />
    </Suspense>
  );
}

async function ParentEveningView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/oudercontact`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };
  const canEdit = can(membership.role, "rooster", "publiceren");
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;
  const full = pruneParentEvening(school, await getParentEvening(id));
  // Wie niet plant, krijgt van de server alleen de eigen gesprekken: de namen van leerlingen blijven bij wie ze nodig heeft.
  const plan = canEdit ? full : onlyTeacher(full, myTeacherId);

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="oudercontact" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0">
        <ParentEveningPlanner organizationId={id} school={school} initial={plan} canEdit={canEdit} myTeacherId={myTeacherId} />
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
