import type { Metadata } from "next";
import { scheduleOn } from "@/lib/approval";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { MyDayView } from "@/components/MyDayView";
import { OfflineReady } from "@/components/OfflineReady";
import { TopBar } from "@/components/TopBar";
import { parseIsoDate } from "@/lib/holidays";
import { classToday, myDay, type ClassPupilToday } from "@/lib/my-day";
import { can } from "@/lib/permissions";
import { listBookings } from "@/lib/server/bookings";
import { getStagePlan } from "@/lib/server/stages";
import { pruneStagePlan, visitsOn } from "@/lib/stages";
import { getCarePlan } from "@/lib/server/care";
import { getMeetingPlan } from "@/lib/server/meetings";
import { pruneMeetingPlan } from "@/lib/meetings";
import { getCouncilPlan } from "@/lib/server/councils";
import { getDutyPlan } from "@/lib/server/duties";
import { getExamPlan } from "@/lib/server/exams";
import { getParentEvening } from "@/lib/server/parent-evening";
import { listSchedules } from "@/lib/server/schools";
import { getDailySchoolData } from "@/lib/server/activities";
import { getMembership, requireSession } from "@/lib/server/session";
import { getSubstitutionDay } from "@/lib/server/substitutions";
import {
  getFeedToken,
  getTeacherLink,
  listTeacherLinks,
} from "@/lib/server/teachers";
import { FeedLink } from "@/components/FeedLink";
import {
  canWithdrawOwnAbsence,
  dayIndexOf,
  nextSchoolDay,
  ownAffected,
  schoolOpen,
} from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";
import { swapOptions } from "@/lib/lesson-moves";
import {
  firstSwappablePeriod,
  swapViews,
  type SwapView,
} from "@/lib/lesson-swaps";
import { brusselsMinutes } from "@/lib/where-now";
import { careOn } from "@/lib/substitutions";
import { meetingBusy } from "@/lib/meetings";
import { pruneCarePlan, titularClassIds } from "@/lib/care";
import { listSwapsOf } from "@/lib/server/swaps";
import { listClassTests } from "@/lib/server/class-tests";
import type { SwapChoice } from "@/components/SwapPanel";

export const metadata: Metadata = { title: "Mijn dag · Roostr" };

export default function MyDayPage({
  params,
  searchParams,
}: PageProps<"/scholen/[id]/mijn-dag">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <MyDayContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MyDayContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/mijn-dag`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getDailySchoolData(id);
  if (!stored) notFound();
  const school = stored.data;

  const today = dayOf(new Date());
  const asked =
    typeof query.datum === "string" && parseIsoDate(query.datum)
      ? query.datum
      : null;
  const isSchoolDay = (d: string) =>
    dayIndexOf(school.grid, d) !== null &&
    school.grid.periods.some((_, p) => schoolOpen(school, d, p));
  const date =
    asked ?? (isSchoolDay(today) ? today : nextSchoolDay(school, today));

  // Wie het rooster mag publiceren, bekijkt de dag van elke leerkracht; de anderen alleen hun eigen dag.
  const canPickAnyone = can(membership.role, "rooster", "publiceren");
  const own = await getTeacherLink(id, session.user.id);
  const wanted =
    typeof query.leerkracht === "string" &&
    school.teachers.some((t) => t.id === query.leerkracht)
      ? query.leerkracht
      : null;
  const teacherId = canPickAnyone
    ? (wanted ?? own)
    : own && school.teachers.some((t) => t.id === own)
      ? own
      : null;

  const published = scheduleOn(await listSchedules(id), date) ?? null;
  let result = null;
  let withdrawable = false;
  let taskLessons: {
    lessonId: string;
    period: number;
    label: string;
    task: string;
  }[] = [];
  let swapChoices: SwapChoice[] = [];
  let swaps: SwapView[] = [];
  // De klas van de klastitularis: wie er vandaag niet (de hele dag) in de klas is.
  let myClass: { classIds: string[]; names: string; pupils: ClassPupilToday[] } | null = null;
  if (teacherId && published) {
    const links = await listTeacherLinks(id);
    const userIds = new Set(
      links.filter((l) => l.teacherId === teacherId).map((l) => l.userId),
    );
    const [
      day,
      duties,
      care,
      bookings,
      councils,
      parentEvening,
      exams,
      meetings,
      tests,
      stages,
    ] = await Promise.all([
      getSubstitutionDay(id, date),
      getDutyPlan(id),
      getCarePlan(id),
      listBookings(id, date),
      getCouncilPlan(id),
      getParentEvening(id),
      getExamPlan(id),
      getMeetingPlan(id),
      listClassTests(id, date, date),
      getStagePlan(id),
    ]);
    result = myDay(school, published.placements, teacherId, date, {
      day,
      duties,
      care,
      bookings: bookings.filter((b) => userIds.has(b.userId)),
      councils,
      parentEvening,
      exams,
      activities: stored.activities,
      meetings: pruneMeetingPlan(school, meetings),
      tests,
      stages: pruneStagePlan(school, stages),
    });
    const myClassIds = titularClassIds(school, teacherId);
    if (myClassIds.length > 0) {
      myClass = {
        classIds: myClassIds,
        names: myClassIds.map((c) => school.classes.find((k) => k.id === c)?.name ?? "?").join(" en "),
        pupils: classToday(school, myClassIds, date, { care: pruneCarePlan(school, care), stages: pruneStagePlan(school, stages), absences: day.absences }),
      };
    }
    // Lesuren ruilen: alleen op de eigen dag, vandaag of later.
    if (teacherId === own) {
      const ord = (n: number) =>
        `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;
      const className = (ids: string[]) =>
        ids
          .map((c) => school.classes.find((k) => k.id === c)?.name ?? "?")
          .join(", ");
      const teacherName = (id: string) =>
        school.teachers.find((t) => t.id === id)?.name ?? "?";
      if (date >= today) {
        const busy = new Set([
          ...careOn(school, pruneCarePlan(school, care), date, day.absences, pruneStagePlan(school, stages))
            .busy,
          ...meetingBusy(school, meetings, date),
          ...visitsOn(pruneStagePlan(school, stages), date, teacherId).flatMap(({ visit }) =>
            Array.from({ length: visit.to - visit.from + 1 }, (_, i) => `${teacherId}@${visit.from + i}`),
          ),
        ]);
        const from = firstSwappablePeriod(
          school.grid.periods,
          date,
          today,
          brusselsMinutes(),
        );
        swapChoices = swapOptions(
          school,
          published.placements,
          date,
          day,
          teacherId,
          busy,
        )
          .filter((o) => o.mine.period >= from && o.theirs.period >= from)
          .map((o) => {
            const a = school.lessons.find((l) => l.id === o.mine.lessonId)!;
            const b = school.lessons.find((l) => l.id === o.theirs.lessonId)!;
            return {
              lessonId: a.id,
              period: o.mine.period,
              otherLessonId: b.id,
              otherPeriod: o.theirs.period,
              mine: `${a.subject} ${className(a.class_ids)}, ${ord(o.mine.period + 1)} lesuur`,
              theirs: `${b.subject} van ${b.teacher_ids.map(teacherName).join(" en ")}, ${ord(o.theirs.period + 1)} lesuur`,
            };
          });
      }
      const all = await listSwapsOf(id, teacherId, today);
      const days = new Map<
        string,
        Awaited<ReturnType<typeof getSubstitutionDay>>
      >([[date, day]]);
      for (const d of new Set(
        all.filter((s) => s.status === "aanvaard").map((s) => s.date),
      ))
        if (!days.has(d)) days.set(d, await getSubstitutionDay(id, d));
      swaps = swapViews(
        school,
        all,
        teacherId,
        (d) => days.get(d)?.moves ?? [],
      ).filter(
        (s) =>
          s.status === "gevraagd" || s.status === "aanvaard" || s.date === date,
      );
    }
    withdrawable =
      teacherId === own &&
      canWithdrawOwnAbsence(
        school,
        published.placements,
        date,
        day,
        teacherId,
        duties,
      ) === null;
    // Afwezig, vandaag of later: de eigen lessen om een opdracht bij klaar te zetten.
    if (
      teacherId === own &&
      date >= today &&
      day.absences.some((a) => a.teacherId === teacherId)
    ) {
      const className = new Map(school.classes.map((c) => [c.id, c.name]));
      taskLessons = ownAffected(
        school,
        published.placements,
        date,
        day,
        teacherId,
      ).map((x) => ({
        lessonId: x.lessonId,
        period: x.period,
        label: `${x.period + 1}${x.period === 0 || x.period === 7 || x.period >= 19 ? "ste" : "de"} lesuur: ${x.subject} ${x.classIds.map((c) => className.get(c) ?? "?").join(", ")}`,
        task: x.task,
      }));
    }
  }

  // Het eigen agenda-abonnement, voor wie als leerkracht gekoppeld is (undefined: niet tonen).
  const feedToken =
    own && school.teachers.some((t) => t.id === own)
      ? await getFeedToken(id, session.user.id)
      : undefined;

  return (
    <>
      <TopBar
        userName={session.user.name}
        school={{ id, name: membership.schoolName }}
        active="mijn-dag"
      />
      <main id="inhoud" className="mx-auto w-full max-w-3xl p-6">
        <OfflineReady renderedAt={new Date().toISOString()} what="Mijn dag" />
        <MyDayView
          key={`${date}-${teacherId ?? ""}`}
          organizationId={id}
          withdrawable={withdrawable}
          canReport={
            teacherId !== null &&
            teacherId === own &&
            !!published &&
            date >= today &&
            isSchoolDay(date)
          }
          date={date}
          today={today}
          prev={nextSchoolDay(school, date, -1)}
          next={nextSchoolDay(school, date, 1)}
          published={!!published}
          teacher={
            teacherId
              ? (school.teachers.find((t) => t.id === teacherId) ?? null)
              : null
          }
          own={teacherId !== null && teacherId === own}
          linked={own !== null}
          choices={
            canPickAnyone
              ? school.teachers.map((t) => ({ id: t.id, name: t.name }))
              : null
          }
          day={result}
          taskLessons={taskLessons}
          swapChoices={swapChoices}
          swaps={swaps}
          myClass={myClass}
        />
        {feedToken !== undefined && (
          <FeedLink organizationId={id} token={feedToken} />
        )}
      </main>
      <PoweredBy />
    </>
  );
}
