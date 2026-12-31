import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import { TopBar } from "@/components/TopBar";
import { Tutorial } from "@/components/Tutorial";
import { tutorialDone } from "@/lib/server/tutorial";
import { Workspace } from "@/components/Workspace";
import { assistantAvailable } from "@/lib/assistant/run";
import { can, isAdmin } from "@/lib/permissions";
import { backupAgeText, backupDue, reminderDays } from "@/lib/backup";
import { BackupReminder } from "@/components/BackupReminder";
import { listScheduleComments } from "@/lib/server/approval";
import { getSchoolData, listSchedules, previousPublished } from "@/lib/server/schools";
import { teacherChanges } from "@/lib/compare";
import { getMembership, requireSession } from "@/lib/server/session";
import { carePlanFrom, careOf, onlyStaff, pruneCarePlan } from "@/lib/care";
import { pruneMeetingPlan } from "@/lib/meetings";
import { dutiesOf } from "@/lib/duties";
import { getDutyPlan } from "@/lib/server/duties";
import { getStagePlan } from "@/lib/server/stages";
import { getCarePlan } from "@/lib/server/care";
import { getSchoolLogo } from "@/lib/server/logo";
import { getMeetingPlan } from "@/lib/server/meetings";
import { upcomingFor } from "@/lib/server/substitutions";
import { getTeacherLink, latestWishRequest, listOpenWishRequests, listTeacherLinks } from "@/lib/server/teachers";
import { listWishLinks } from "@/lib/server/wish-links";
import { dayOf } from "@/lib/wish-period";
import { parseShow } from "@/lib/quick-nav";

export const metadata: Metadata = { title: "Rooster · Roostr" };

export default function SchoolPage({ params, searchParams }: PageProps<"/scholen/[id]">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <School params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function School({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const { toon } = await searchParams;
  const session = await requireSession(`/scholen/${id}`);
  const membership = await getMembership(id, session.user.id);
  // Wie geen lid is, krijgt dezelfde 404 als bij een school die niet bestaat.
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();

  const stored = await getSchoolData(id);
  if (!stored) notFound();

  const canGenerate = can(membership.role, "rooster", "berekenen");
  const canPublish = can(membership.role, "rooster", "publiceren");
  const canApprove = can(membership.role, "rooster", "goedkeuren");
  const all = await listSchedules(id);
  // Leerkrachten zien alleen het gepubliceerde rooster, geen concepten.
  // Wie het rooster niet maakt, ziet het gepubliceerde rooster en een gepland rooster (een roosterwissel).
  const visible = canGenerate || canPublish ? all : all.filter((s) => s.status === "gepubliceerd" || s.status === "gepland");

  // Het verloop van de goedkeuring is voor wie concepten ziet, niet voor leerkrachten.
  const comments = canGenerate || canApprove ? await listScheduleComments(id, visible.map((s) => s.id)) : [];

  const creatorIds = [...new Set(visible.map((s) => s.createdBy).filter((v): v is string => !!v))];
  const creators = creatorIds.length
    ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, creatorIds))
    : [];
  const creatorName = new Map(creators.map((c) => [c.id, c.name]));

  // Is dit lid zelf een leerkracht uit de gegevens? Dan krijgt het "Mijn rooster" en kan het wensen doorgeven.
  const canEdit = can(membership.role, "gegevens", "bewerken");
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && stored.data.teachers.some((t) => t.id === linked) ? linked : null;
  const myRequest = myTeacherId ? await latestWishRequest(id, myTeacherId) : null;
  const openRequests = canEdit ? await listOpenWishRequests(id) : [];
  const linkTeachers = new Set(canEdit ? (await listWishLinks(id)).map((l) => l.teacherId) : []);
  const published = all.find((s) => s.status === "gepubliceerd");
  const allDuties = await getDutyPlan(id);
  const fullCare = pruneCarePlan(stored.data, await getCarePlan(id));
  const dutyPlan = myTeacherId ? allDuties : null;
  const mySubstitutions =
    myTeacherId && published ? (await upcomingFor(id, stored.data, published.placements, myTeacherId, dayOf(new Date()), dutyPlan)).length : 0;
  const myDuties = myTeacherId && dutyPlan ? dutiesOf(dutyPlan, myTeacherId).length : 0;
  // Na het publiceren toont de werkruimte wat er nog te regelen valt.
  const next =
    canGenerate && published
      ? {
          linkedTeachers: (await listTeacherLinks(id)).filter((l) => stored.data.teachers.some((t) => t.id === l.teacherId)).length,
          dutyAssignments: allDuties.assignments.filter((a) => a.teacherIds.length > 0).length,
          careItems: fullCare.items.length,
          stagePlacements: (await getStagePlan(id)).placements.length,
        }
      : null;
  // Toezichten en begeleiding bij het rooster van een leerkracht; begeleiding van anderen alleen voor wie ze regelt.
  const outside = published
    ? { duties: allDuties, care: carePlanFrom(canPublish ? fullCare : onlyStaff(fullCare, myTeacherId), dayOf(new Date())) }
    : null;
  const myCare = myTeacherId ? careOf(fullCare, myTeacherId).length : 0;
  // Een nieuw rooster: wat er voor deze leerkracht verandert tegenover het vorige gepubliceerde rooster.
  // Een gepland rooster (roosterwissel) gaat voor: dan wat er vanaf die datum verandert.
  const planned = all.find((s) => s.status === "gepland" && s.validFrom);
  const previous = myTeacherId && published && !planned ? await previousPublished(id, published.id) : null;
  const myChanges =
    myTeacherId && published && planned
      ? {
          publishedId: `${planned.id}@${planned.validFrom}`,
          since: published.name,
          from: planned.validFrom,
          items: teacherChanges(stored.data, published.placements, planned.placements, myTeacherId).map((c) => c.text),
        }
      : myTeacherId && published && previous
        ? { publishedId: published.id, since: previous.name, items: teacherChanges(stored.data, previous.placements, published.placements, myTeacherId).map((c) => c.text) }
        : null;

  // Een collega die via een uitnodiging hier binnenkomt, krijgt de rondleiding over wat die zelf met Roostr doet.
  // Wie het rooster maakt, krijgt ze bij Mijn scholen (daar kom je na het aanmaken van een account).
  const showTutorial = !canGenerate && !(await tutorialDone(session.user.id));

  return (
    <Workspace
      school={{ name: membership.schoolName, ...stored.data }}
      topBar={
        <>
          <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="rooster" />
          {isAdmin(membership.role) && backupDue(stored.backupAt, new Date(), reminderDays(process.env.ROOSTR_BACKUP_REMINDER_DAYS)) && (
            <BackupReminder organizationId={id} last={backupAgeText(stored.backupAt, new Date())} />
          )}
          {showTutorial && <Tutorial kind="collega" className="mx-6 mt-4" />}
        </>
      }
      saved={{
        organizationId: id,
        dataVersion: stored.version,
        canGenerate,
        canEdit,
        myTeacherId,
        // "Snel naar" opent het rooster van een klas, leerkracht of lokaal.
        show: parseShow(toon, stored.data),
        mySubstitutions,
        myDuties,
        myCare,
        myChanges,
        next,
        outside,
        meetings: pruneMeetingPlan(stored.data, await getMeetingPlan(id)),
        logo: await getSchoolLogo(id),
        myRequest: myRequest && {
          status: myRequest.status,
          createdAt: myRequest.createdAt.toISOString(),
          unavailable: myRequest.unavailable,
          wishes: myRequest.wishes,
          note: myRequest.note,
        },
        wishRequests: openRequests.map((r) => ({
          id: r.id,
          teacherId: r.teacherId,
          unavailable: r.unavailable,
          wishes: r.wishes,
          note: r.note,
          createdAt: r.createdAt.toISOString(),
          sentBy: r.sentBy,
          viaLink: !r.sentBy && linkTeachers.has(r.teacherId),
        })),
        wishPeriod: stored.wishFrom && stored.wishUntil ? { from: stored.wishFrom, until: stored.wishUntil } : null,
        today: dayOf(new Date()),
        canPublish,
        canApprove,
        requireApproval: stored.requireApproval,
        assistantEnabled: assistantAvailable(),
        schedules: visible.map((s) => ({
          id: s.id,
          name: s.name,
          status: s.status,
          validFrom: s.validFrom ?? null,
          notes: comments
            .filter((c) => c.scheduleId === s.id)
            .map((c) => ({
              id: c.id,
              kind: c.kind,
              body: c.body,
              about: c.about ?? null,
              createdAt: c.createdAt.toISOString(),
              author: c.author,
            })),
          createdAt: s.createdAt.toISOString(),
          createdBy: s.createdBy ? (creatorName.get(s.createdBy) ?? null) : null,
          dataVersion: s.dataVersion,
          placements: s.placements,
          pins: s.pins,
          score: s.score ?? null,
        })),
      }}
    />
  );
}
