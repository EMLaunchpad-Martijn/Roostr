import type { Metadata } from "next";
import { scheduleOn } from "@/lib/approval";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { RoomBoard } from "@/components/RoomBoard";
import { TopBar } from "@/components/TopBar";
import { parseIsoDate } from "@/lib/holidays";
import { can } from "@/lib/permissions";
import { careRoomSlots, pruneCarePlan } from "@/lib/care";
import { listBookings, upcomingBookings } from "@/lib/server/bookings";
import { getCarePlan } from "@/lib/server/care";
import { listSchedules } from "@/lib/server/schools";
import { getDailySchoolData } from "@/lib/server/activities";
import { getMembership, requireSession } from "@/lib/server/session";
import { dayIndexOf, nextSchoolDay, schoolOpen } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Lokalen · Roostr" };

export default function RoomsPage({ params, searchParams }: PageProps<"/scholen/[id]/lokalen">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Rooms params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Rooms({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/lokalen`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getDailySchoolData(id);
  if (!stored) notFound();
  const school = { name: membership.schoolName, ...stored.data };

  const today = dayOf(new Date());
  const asked = typeof query.datum === "string" && parseIsoDate(query.datum) ? query.datum : null;
  const isSchoolDay = (d: string) => dayIndexOf(school.grid, d) !== null && school.grid.periods.some((_, p) => schoolOpen(school, d, p));
  const date = asked ?? (isSchoolDay(today) ? today : nextSchoolDay(school, today));
  const published = scheduleOn(await listSchedules(id), date) ?? null;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="lokalen" />
      <main id="inhoud" className="mx-auto w-full max-w-7xl p-6">
        <RoomBoard
          key={date}
          organizationId={id}
          school={school}
          placements={published?.placements ?? []}
          published={!!published}
          date={date}
          today={today}
          isSchoolDay={isSchoolDay(date)}
          prev={nextSchoolDay(school, date, -1)}
          next={nextSchoolDay(school, date, 1)}
          bookings={await listBookings(id, date)}
          care={careRoomSlots(pruneCarePlan(school, await getCarePlan(id)))}
          mine={await upcomingBookings(id, session.user.id, today)}
          userId={session.user.id}
          canManage={can(membership.role, "rooster", "publiceren")}
        />
      </main>
      <PoweredBy />
    </>
  );
}
