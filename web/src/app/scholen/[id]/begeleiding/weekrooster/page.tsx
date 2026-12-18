import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { ClassWeekGrid } from "@/components/ClassWeekGrid";
import { PrintButton } from "@/components/PrintButton";
import { TopBar } from "@/components/TopBar";
import { scheduleOn } from "@/lib/approval";
import { pruneCarePlan } from "@/lib/care";
import { can } from "@/lib/permissions";
import { getCarePlan } from "@/lib/server/care";
import { getClassDisplay } from "@/lib/server/class-display";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";
import { studentWeek } from "@/lib/student-week";
import { weekOn } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Weekrooster van een leerling · Roostr" };

export default function StudentWeekPage({ params, searchParams }: PageProps<"/scholen/[id]/begeleiding/weekrooster">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <StudentWeekView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function StudentWeekView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const itemId = typeof query.item === "string" ? query.item : "";
  const session = await requireSession(`/scholen/${id}/begeleiding/weekrooster?item=${encodeURIComponent(itemId)}`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = stored.data;
  const plan = pruneCarePlan(school, await getCarePlan(id));
  const today = dayOf(new Date());
  const schedule = scheduleOn(await listSchedules(id), today);
  const display = await getClassDisplay(id);
  const week = schedule ? studentWeek(school, schedule.placements, plan, itemId, weekOn(school, today), display.pictos) : null;
  if (!week) notFound();
  // Zoals bij de begeleiding: wie ze regelt ziet elke leerling, een begeleider alleen de eigen leerlingen.
  const linked = await getTeacherLink(id, session.user.id);
  if (!can(membership.role, "rooster", "publiceren") && !(linked && week.staffIds.includes(linked))) notFound();
  const abWeek = weekOn(school, today);

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="begeleiding" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0" data-student-week={week.label}>
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/scholen/${id}/begeleiding`} className="text-sm font-medium underline underline-offset-2">
            Terug naar de begeleiding
          </Link>
          <PrintButton />
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">
          Weekrooster {week.label} ({week.className})
          {abWeek ? `, week ${abWeek}` : ""}
        </h1>
        <p className="mt-2 max-w-prose text-ink-soft print:hidden">
          Het rooster van {week.className} met de begeleiding van deze leerling erin. De les die de leerling dan mist, staat doorstreept. Om af te drukken voor
          de leerling of de ouders.
        </p>
        <div className="mt-6">
          <ClassWeekGrid days={school.grid.days} periods={school.grid.periods} cells={week.cells} closed={school.grid.closed} />
        </div>
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
