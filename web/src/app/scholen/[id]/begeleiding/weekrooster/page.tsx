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
import { getStagePlan } from "@/lib/server/stages";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";
import { pruneStagePlan } from "@/lib/stages";
import { studentWeek, type StudentRef } from "@/lib/student-week";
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
  // Een leerling met begeleiding (?item=) of op stage (?stage=).
  const stageId = typeof query.stage === "string" ? query.stage : "";
  const ref: StudentRef = stageId ? { stage: stageId } : { item: typeof query.item === "string" ? query.item : "" };
  const self = "stage" in ref ? `stage=${encodeURIComponent(ref.stage)}` : `item=${encodeURIComponent(ref.item)}`;
  const session = await requireSession(`/scholen/${id}/begeleiding/weekrooster?${self}`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = stored.data;
  const plan = pruneCarePlan(school, await getCarePlan(id));
  const today = dayOf(new Date());
  const schedule = scheduleOn(await listSchedules(id), today);
  const display = await getClassDisplay(id);
  const stagePlan = pruneStagePlan(school, await getStagePlan(id));
  const week = schedule ? studentWeek(school, schedule.placements, plan, ref, weekOn(school, today), display.pictos, { plan: stagePlan, today }) : null;
  if (!week) notFound();
  // Zoals bij de begeleiding: wie ze regelt ziet elke leerling, een begeleider (ook van de stage) alleen de eigen leerlingen.
  const linked = await getTeacherLink(id, session.user.id);
  if (!can(membership.role, "rooster", "publiceren") && !(linked && week.staffIds.includes(linked))) notFound();
  const abWeek = weekOn(school, today);
  const fromStage = "stage" in ref;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active={fromStage ? "stages" : "begeleiding"} />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0" data-student-week={week.label}>
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/scholen/${id}/${fromStage ? "stages" : "begeleiding"}`} className="text-sm font-medium underline underline-offset-2">
            {fromStage ? "Terug naar de stages" : "Terug naar de begeleiding"}
          </Link>
          <PrintButton />
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">
          Weekrooster {week.label} ({week.className})
          {abWeek ? `, week ${abWeek}` : ""}
        </h1>
        <p className="mt-2 max-w-prose text-ink-soft print:hidden">
          Het rooster van {week.className} met de begeleiding en de stage van deze leerling erin. De les die de leerling dan mist, staat doorstreept. Om af
          te drukken voor de leerling of de ouders.
        </p>
        {week.stages.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1" data-student-stages>
            {week.stages.map((s) => (
              <li key={s.id}>
                Op stage bij {s.place}
                {s.town ? ` in ${s.town}` : ""}, {s.when}.
              </li>
            ))}
          </ul>
        )}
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
