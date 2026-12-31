import { pruneStagePlan } from "@/lib/stages";
import { getStagePlan } from "@/lib/server/stages";
import type { Metadata } from "next";
import { scheduleOn } from "@/lib/approval";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { SubstitutionPlanner } from "@/components/SubstitutionPlanner";
import { TopBar } from "@/components/TopBar";
import { parseIsoDate } from "@/lib/holidays";
import { can } from "@/lib/permissions";
import { listSchedules } from "@/lib/server/schools";
import { getDailySchoolData } from "@/lib/server/activities";
import { activitiesOn, companionsOn } from "@/lib/activities";
import { getMembership, requireSession } from "@/lib/server/session";
import { pruneCarePlan } from "@/lib/care";
import { getCarePlan } from "@/lib/server/care";
import { getMeetingPlan } from "@/lib/server/meetings";
import { pruneMeetingPlan } from "@/lib/meetings";
import { getDutyPlan } from "@/lib/server/duties";
import { mailEnabled } from "@/lib/server/mail";
import { getSubstitutionDay, listSubstitutionDays, upcomingFor } from "@/lib/server/substitutions";
import { getTeacherLink } from "@/lib/server/teachers";
import { dayIndexOf, nextSchoolDay, recentCounts, schoolOpen, schoolYearStart, substitutionTally, weekDates, weekSummary } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Vervangingen · Roostr" };

export default function SubstitutionsPage({ params, searchParams }: PageProps<"/scholen/[id]/vervangingen">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Substitutions params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Substitutions({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/vervangingen`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getDailySchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };

  // Zonder (geldige) datum: vandaag, of de eerstvolgende lesdag.
  const today = dayOf(new Date());
  const asked = typeof query.datum === "string" && parseIsoDate(query.datum) ? query.datum : null;
  const isSchoolDay = (d: string) => dayIndexOf(school.grid, d) !== null && school.grid.periods.some((_, p) => schoolOpen(school, d, p));
  const date = asked ?? (isSchoolDay(today) ? today : nextSchoolDay(school, today));

  const published = scheduleOn(await listSchedules(id), date) ?? null;
  const placements = published?.placements ?? [];
  const day = await getSubstitutionDay(id, date);
  const plan = await getDutyPlan(id);

  // Een gekoppelde leerkracht ziet bovenaan wat de komende twee weken voor hem of haar verandert.
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;
  // Eerlijk spreiden: wie nam dit schooljaar al wat over (alleen voor wie vervangingen regelt).
  const canEdit = can(membership.role, "rooster", "publiceren");
  const yearStart = schoolYearStart(date);
  const yearDays = canEdit ? await listSubstitutionDays(id, yearStart, `${Number(yearStart.slice(0, 4)) + 1}-08-31`) : [];
  const recent = Object.fromEntries(recentCounts(yearDays, date));
  const tally = substitutionTally(yearDays);
  // Wie ook op latere bewaarde dagen afwezig staat: daar kan "Terug vanaf deze dag" in één keer bij.
  const later: Record<string, string> = {};
  for (const d of canEdit ? await listSubstitutionDays(id, date, `${Number(date.slice(0, 4)) + 2}-08-31`) : []) {
    if (d.date <= date) continue;
    for (const a of d.absences) later[a.teacherId] = d.date;
  }
  const carePlan = canEdit ? pruneCarePlan(school, await getCarePlan(id)) : null;
  const meetingPlan = canEdit ? pruneMeetingPlan(school, await getMeetingPlan(id)) : null;
  const stagePlan = canEdit ? pruneStagePlan(school, await getStagePlan(id)) : null;

  // De hele week in één oogopslag: wie afwezig is en wat nog open staat.
  const dates = weekDates(school, date);
  const week = published && dates.length > 0 ? weekSummary(school, placements, date, await listSubstitutionDays(id, dates[0], dates[dates.length - 1]), plan) : [];

  const mine = myTeacherId && published ? await upcomingFor(id, school, placements, myTeacherId, today, plan) : [];

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="vervangingen" />
      <main id="inhoud" className="mx-auto w-full max-w-5xl p-6 print:max-w-none print:p-0">
        <SubstitutionPlanner
          key={date}
          organizationId={id}
          school={school}
          placements={placements}
          published={published ? { name: published.name } : null}
          date={date}
          today={today}
          isSchoolDay={isSchoolDay(date)}
          prev={nextSchoolDay(school, date, -1)}
          next={nextSchoolDay(school, date, 1)}
          initial={day}
          dutyPlan={plan}
          canEdit={canEdit}
          mailEnabled={mailEnabled()}
          myTeacherId={myTeacherId}
          mine={mine}
          recent={recent}
          tally={tally}
          yearStart={yearStart}
          carePlan={carePlan}
          meetingPlan={meetingPlan}
          stagePlan={stagePlan}
          week={week}
          screenToken={canEdit ? (stored.screenToken ?? null) : null}
          activities={activitiesOn(stored.activities, date)}
          companions={companionsOn(stored.activities, date)}
          later={later}
          canAddTeacher={can(membership.role, "gegevens", "bewerken")}
        />
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
