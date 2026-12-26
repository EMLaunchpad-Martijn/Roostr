import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { StagePlanner } from "@/components/StagePlanner";
import { TopBar } from "@/components/TopBar";
import { pruneActivityPlan } from "@/lib/activities";
import { can } from "@/lib/permissions";
import { pruneStagePlan, stagesFor, type AbsencesByDate } from "@/lib/stages";
import { listSubstitutionDays } from "@/lib/server/substitutions";
import { getActivityPlan } from "@/lib/server/activities";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getStagePlan } from "@/lib/server/stages";
import { getCarePlan } from "@/lib/server/care";
import { pruneCarePlan, titularClassIds } from "@/lib/care";
import { knownStudents } from "@/lib/students";
import { getTeacherLink } from "@/lib/server/teachers";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Stages · Roostr" };

export default function StagesPage({ params }: PageProps<"/scholen/[id]/stages">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Stages params={params} />
    </Suspense>
  );
}

async function Stages({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/stages`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };
  const [schedules, linked, stagePlan, activityPlan] = await Promise.all([listSchedules(id), getTeacherLink(id, session.user.id), getStagePlan(id), getActivityPlan(id)]);
  // Het gepubliceerde rooster en een gepland rooster vanaf een datum: een bezoek volgt het rooster van die dag.
  const shown = schedules
    .filter((s) => s.status === "gepubliceerd" || s.status === "gepland")
    .map((s) => ({ status: s.status, validFrom: s.validFrom, placements: s.placements }));
  const published = schedules.find((s) => s.status === "gepubliceerd") ?? null;
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;
  // Wie de stages niet regelt, ziet alleen de stages die hij of zij begeleidt of bezoekt, en als klastitularis die van de eigen klas.
  const seesAll = can(membership.role, "rooster", "publiceren");
  const myClassIds = seesAll ? [] : titularClassIds(school, myTeacherId);
  const full = pruneStagePlan(school, stagePlan);
  // Wie op een dag van een stage afwezig gemeld is (alleen wie en welk dagdeel, geen opmerking): daar geen bezoek.
  const today = dayOf(new Date());
  // Wie alles ziet, krijgt de leerlingen van Begeleiding als suggestie (alleen initialen en klas).
  const careStudents = seesAll ? knownStudents(pruneCarePlan(school, await getCarePlan(id)), null) : [];
  const last = full.placements.reduce((max, p) => (p.end > max ? p.end : max), today);
  const absences: AbsencesByDate = {};
  if (seesAll && full.placements.length > 0)
    for (const d of await listSubstitutionDays(id, today, last)) absences[d.date] = d.absences.map((a) => ({ teacherId: a.teacherId, part: a.part }));

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="stages" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0">
        <StagePlanner
          organizationId={id}
          school={school}
          schedules={shown}
          activities={pruneActivityPlan(school, activityPlan)}
          absences={absences}
          published={published ? { name: published.name } : null}
          initial={seesAll ? full : stagesFor(full, myTeacherId, [], myClassIds)}
          canEdit={can(membership.role, "gegevens", "bewerken")}
          seesAll={seesAll}
          myTeacherId={myTeacherId}
          myClassIds={myClassIds}
          today={today}
          careStudents={careStudents}
        />
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
