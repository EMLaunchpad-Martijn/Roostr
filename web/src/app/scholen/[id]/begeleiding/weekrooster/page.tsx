import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { ClassWeekGrid } from "@/components/ClassWeekGrid";
import { PrintButton } from "@/components/PrintButton";
import { TopBar } from "@/components/TopBar";
import { scheduleOn } from "@/lib/approval";
import { carePlanFrom, pruneCarePlan } from "@/lib/care";
import { can } from "@/lib/permissions";
import { getCarePlan } from "@/lib/server/care";
import { getClassDisplay } from "@/lib/server/class-display";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getStagePlan } from "@/lib/server/stages";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";
import { pruneStagePlan } from "@/lib/stages";
import { missedText, studentSummaries, studentWeek, type StudentRef, type StudentWeek } from "@/lib/student-week";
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
  // Een leerling met begeleiding (?item=) of op stage (?stage=), of alle leerlingen van een klas (?klas=) om in één keer af te drukken.
  const classId = typeof query.klas === "string" ? query.klas : "";
  const stageId = typeof query.stage === "string" ? query.stage : "";
  const awayId = typeof query.niet === "string" ? query.niet : "";
  const ref: StudentRef = stageId ? { stage: stageId } : awayId ? { away: awayId } : { item: typeof query.item === "string" ? query.item : "" };
  const self = classId
    ? `klas=${encodeURIComponent(classId)}`
    : "stage" in ref
      ? `stage=${encodeURIComponent(ref.stage)}`
      : "away" in ref
        ? `niet=${encodeURIComponent(ref.away)}`
        : `item=${encodeURIComponent(ref.item)}`;
  const session = await requireSession(`/scholen/${id}/begeleiding/weekrooster?${self}`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = stored.data;
  const today = dayOf(new Date());
  // Begeleiding die al voorbij is, staat niet meer in het weekrooster.
  const plan = carePlanFrom(pruneCarePlan(school, await getCarePlan(id)), today);
  const schedule = scheduleOn(await listSchedules(id), today);
  if (!schedule) notFound();
  const display = await getClassDisplay(id);
  const stagePlan = pruneStagePlan(school, await getStagePlan(id));
  const abWeek = weekOn(school, today);
  const weekOf = (r: StudentRef) => studentWeek(school, schedule.placements, plan, r, abWeek, display.pictos, { plan: stagePlan, today });
  const seesAll = can(membership.role, "rooster", "publiceren");
  const linked = seesAll ? null : await getTeacherLink(id, session.user.id);
  // De klastitularis ziet de weekroosters van de leerlingen van de eigen klas.
  const titularOf = (c: string | undefined) => linked !== null && c !== undefined && school.classes.some((k) => k.id === c && k.titular_id === linked);

  let weeks: StudentWeek[];
  if (classId) {
    // Alle leerlingen van de klas met begeleiding of een stage: voor wie de begeleiding regelt en de klastitularis.
    if (!school.classes.some((c) => c.id === classId) || !(seesAll || titularOf(classId))) notFound();
    weeks = studentSummaries(school, plan, stagePlan, today)
      .filter((st) => st.classIds.includes(classId) && st.classIds.length === 1)
      .flatMap((st) => {
        const w = weekOf(st.care[0] ? { item: st.care[0].id } : st.stages[0] ? { stage: st.stages[0].id } : { away: st.away[0].id });
        return w ? [w] : [];
      });
    if (weeks.length === 0) notFound();
  } else {
    const week = weekOf(ref);
    if (!week) notFound();
    // Zoals bij de begeleiding: wie ze regelt ziet elke leerling, een begeleider (ook van de stage) de eigen leerlingen
    // en de klastitularis de leerlingen van de eigen klas. Alleen niet altijd op school, zonder begeleiding: geen begeleider.
    const own = !("away" in ref) && linked !== null && week.staffIds.includes(linked);
    if (!seesAll && !own && !titularOf(week.classId)) notFound();
    weeks = [week];
  }
  const fromStage = !classId && "stage" in ref;
  const className = school.classes.find((c) => c.id === classId)?.name ?? "";

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active={fromStage ? "stages" : "begeleiding"} />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0" data-student-week={classId ? undefined : weeks[0].label} data-class-weeks={classId ? weeks.length : undefined}>
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/scholen/${id}/${fromStage ? "stages" : "begeleiding"}`} className="text-sm font-medium underline underline-offset-2">
            {fromStage ? "Terug naar de stages" : "Terug naar de begeleiding"}
          </Link>
          <PrintButton />
        </div>
        {classId && (
          <p className="mt-4 max-w-prose text-ink-soft print:hidden">
            De weekroosters van {weeks.length === 1 ? "de leerling" : `de ${weeks.length} leerlingen`} van {className} met begeleiding of een stage, elk op een
            eigen blad.
          </p>
        )}
        {weeks.map((week, i) => (
          <section key={`${week.label}-${week.classId}`} className={i > 0 ? "mt-12 break-before-page print:mt-0" : ""} data-student-sheet={week.label}>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight">
              Weekrooster {week.label} ({week.className})
              {abWeek ? `, week ${abWeek}` : ""}
            </h1>
            {!classId && (
              <p className="mt-2 max-w-prose text-ink-soft print:hidden">
                Het rooster van {week.className} met de begeleiding en de stage van deze leerling erin. De les die de leerling dan mist, staat doorstreept. Om
                af te drukken voor de leerling of de ouders.
              </p>
            )}
            {week.stages.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1" data-student-stages>
                {week.stages.map((st) => (
                  <li key={st.id}>
                    Op stage bij {st.place}
                    {st.town ? ` in ${st.town}` : ""}, {st.when}.
                  </li>
                ))}
              </ul>
            )}
            {week.missed.length > 0 && (
              <p className="mt-3" data-student-missed-week>
                Mist per week door begeleiding: {week.missed.map(missedText).join(", ")}.
              </p>
            )}
            <div className="mt-6">
              <ClassWeekGrid days={school.grid.days} periods={school.grid.periods} cells={week.cells} closed={school.grid.closed} />
            </div>
          </section>
        ))}
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
