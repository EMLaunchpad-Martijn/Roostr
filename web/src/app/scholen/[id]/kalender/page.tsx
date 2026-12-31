import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActivityEditor } from "@/components/ActivityEditor";
import { PoweredBy } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import { YearCalendar } from "@/components/YearCalendar";
import { pruneActivityPlan } from "@/lib/activities";
import { pruneCouncilPlan } from "@/lib/councils";
import { getActivityPlan } from "@/lib/server/activities";
import { pruneExamPlan } from "@/lib/exams";
import { schoolYearStart } from "@/lib/holidays";
import { pruneParentEvening } from "@/lib/parent-evening";
import { can } from "@/lib/permissions";
import { getCouncilPlan } from "@/lib/server/councils";
import { getExamPlan } from "@/lib/server/exams";
import { getParentEvening } from "@/lib/server/parent-evening";
import { getSchoolData } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";
import { dayOf } from "@/lib/wish-period";
import { schoolDayCount, yearAgenda, yearEvents } from "@/lib/year-calendar";

export const metadata: Metadata = { title: "Jaarkalender · Roostr" };

export default function YearCalendarPage({ params, searchParams }: PageProps<"/scholen/[id]/kalender">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <CalendarContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CalendarContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/kalender`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = stored.data;

  const today = dayOf(new Date());
  const current = schoolYearStart(new Date(`${today}T12:00:00Z`));
  const asked = typeof query.jaar === "string" && /^\d{4}$/.test(query.jaar) ? Number(query.jaar) : null;
  const startYear = asked !== null && Math.abs(asked - current) <= 5 ? asked : current;

  const linked = await getTeacherLink(id, session.user.id);
  const teacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;
  const [councils, evening, exams, activityPlan] = await Promise.all([getCouncilPlan(id), getParentEvening(id), getExamPlan(id), getActivityPlan(id)]);
  const activities = pruneActivityPlan(school, activityPlan);
  const canEdit = can(membership.role, "rooster", "publiceren");
  // Alles wordt hier op de server samengevat: gezinnen en leerlingen gaan niet mee naar de browser.
  const events = yearEvents(
    school,
    { councils: pruneCouncilPlan(school, councils), evening: pruneParentEvening(school, evening), exams: pruneExamPlan(school, exams), activities },
    startYear,
    teacherId,
  );

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="kalender" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0">
        <YearCalendar
          organizationId={id}
          schoolName={membership.schoolName}
          startYear={startYear}
          currentYear={current}
          today={today}
          days={school.grid.days.length}
          events={events}
          agenda={yearAgenda(school, events, startYear)}
          schoolDays={schoolDayCount(school, events, startYear)}
          isTeacher={teacherId !== null}
        />
        {canEdit && (
          <ActivityEditor
            organizationId={id}
            classes={school.classes.map((c) => ({ id: c.id, name: c.name }))}
            teachers={[...school.teachers].sort((a, b) => a.name.localeCompare(b.name, "nl")).map((t) => ({ id: t.id, name: t.name }))}
            initial={activities}
          />
        )}
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
