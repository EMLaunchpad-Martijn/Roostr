import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { CarePlanner } from "@/components/CarePlanner";
import { getStagePlan } from "@/lib/server/stages";
import { pruneStagePlan } from "@/lib/stages";
import { dayOf } from "@/lib/wish-period";
import { TopBar } from "@/components/TopBar";
import { onlyStaff, pruneCarePlan } from "@/lib/care";
import { can } from "@/lib/permissions";
import { getCarePlan } from "@/lib/server/care";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";

export const metadata: Metadata = { title: "Begeleiding · Roostr" };

export default function CarePage({ params }: PageProps<"/scholen/[id]/begeleiding">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Care params={params} />
    </Suspense>
  );
}

async function Care({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/begeleiding`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };
  const published = (await listSchedules(id)).find((s) => s.status === "gepubliceerd") ?? null;
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;
  // Wie de begeleiding niet regelt (beheerder, roostermaker, directie), krijgt alleen de eigen begeleidingen te zien.
  const seesAll = can(membership.role, "rooster", "publiceren");
  const full = pruneCarePlan(school, await getCarePlan(id));
  const plan = seesAll ? full : onlyStaff(full, myTeacherId);

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="begeleiding" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0">
        <CarePlanner
          organizationId={id}
          school={school}
          placements={published?.placements ?? []}
          published={published ? { name: published.name } : null}
          initial={plan}
          canEdit={can(membership.role, "gegevens", "bewerken")}
          seesAll={seesAll}
          myTeacherId={myTeacherId}
          stagePlan={pruneStagePlan(school, await getStagePlan(id))}
          today={dayOf(new Date())}
        />
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
