import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { ClassTestBoard } from "@/components/ClassTestBoard";
import { TopBar } from "@/components/TopBar";
import { classesOf, mondayOfIso } from "@/lib/class-tests";
import { parseIsoDate } from "@/lib/holidays";
import { can } from "@/lib/permissions";
import { getDailySchoolData } from "@/lib/server/activities";
import { getTestLimits, listClassTests } from "@/lib/server/class-tests";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";
import { dayIndexOf, schoolOpen, weekDates } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Toetsen · Roostr" };

export default function TestsPage({ params, searchParams }: PageProps<"/scholen/[id]/toetsen">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Tests params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Tests({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/toetsen`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getDailySchoolData(id);
  if (!stored) notFound();
  const school = stored.data;

  const today = dayOf(new Date());
  const asked = typeof query.week === "string" && parseIsoDate(query.week) ? query.week : today;
  const dates = weekDates(school, mondayOfIso(asked));
  const open = (d: string) => dayIndexOf(school.grid, d) !== null && school.grid.periods.some((_, p) => schoolOpen(school, d, p));
  const tests = dates.length ? await listClassTests(id, dates[0], dates[dates.length - 1]) : [];
  const planner = can(membership.role, "rooster", "publiceren");
  const link = await getTeacherLink(id, session.user.id);
  const own = link && school.teachers.some((t) => t.id === link) ? link : null;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="examens" />
      <main id="inhoud" className="mx-auto w-full max-w-7xl p-6">
        <ClassTestBoard
          key={dates[0]}
          organizationId={id}
          school={{ classes: school.classes, teachers: school.teachers, lessons: school.lessons, periods: school.grid.periods, days: school.grid.days }}
          dates={dates.map((d) => ({ date: d, open: open(d) }))}
          today={today}
          tests={tests.map(({ createdBy, ...t }) => ({ ...t, removable: planner || createdBy === session.user.id || (own !== null && t.teacherId === own) }))}
          limits={await getTestLimits(id)}
          planner={planner}
          own={own}
          ownClasses={own ? classesOf(school, own) : []}
          wantedClass={typeof query.klas === "string" && school.classes.some((c) => c.id === query.klas) ? query.klas : null}
        />
      </main>
      <PoweredBy />
    </>
  );
}
