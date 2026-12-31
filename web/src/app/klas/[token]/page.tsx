import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HeaderLogo, SchoolLogo } from "@/components/Brand";
import { ClassDayList } from "@/components/ClassDayList";
import { NowMarker } from "@/components/NowMarker";
import { RoomDayList, roomLine } from "@/components/RoomDayList";
import { ScreenRefresh } from "@/components/ScreenRefresh";
import { pruneActivityPlan } from "@/lib/activities";
import { scheduleOn } from "@/lib/approval";
import { classDay } from "@/lib/class-day";
import { testsOf, testText } from "@/lib/class-tests";
import { listClassTests } from "@/lib/server/class-tests";
import { pruneExamPlan } from "@/lib/exams";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { occupied, roomDay, roomNow, type RoomDayItem } from "@/lib/room-day";
import { isScreenToken } from "@/lib/screen";
import { listBookings } from "@/lib/server/bookings";
import { getCarePlan } from "@/lib/server/care";
import { careRoomSlots, pruneCarePlan } from "@/lib/care";
import { getActivityPlan } from "@/lib/server/activities";
import { getSchoolLogo } from "@/lib/server/logo";
import { findClassScreen } from "@/lib/server/class-display";
import { getExamPlan } from "@/lib/server/exams";
import { listSchedules } from "@/lib/server/schools";
import { getSubstitutionDay } from "@/lib/server/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = {
  title: "Dagplanning · Roostr",
  // Een geheime link: niet in zoekmachines en geen voorbeeld bij het delen.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ClassScreenPage({ params, searchParams }: PageProps<"/klas/[token]">) {
  return (
    <Suspense fallback={null}>
      <ClassScreen params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ClassScreen({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  const query = await searchParams;
  if (!isScreenToken(token)) notFound();
  const school = await findClassScreen(token);
  if (!school) notFound();
  const data = school.data;
  const classes = [...data.classes].sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));
  const klass = classes.find((c) => c.id === query.klas);
  const today = dayOf(new Date());
  // ?datum= om vooraf te bekijken; anders vandaag (ook in het weekend: dan staat er dat er geen school is).
  const date = typeof query.datum === "string" && parseIsoDate(query.datum) ? query.datum : today;
  const time = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", hour: "2-digit", minute: "2-digit" }).format(new Date());

  const rooms = [...data.rooms].sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));
  const room = klass ? undefined : rooms.find((r) => r.id === query.lokaal);
  if (room) return <RoomScreen token={token} school={school} roomId={room.id} date={date} today={today} time={time} hour={query.uur} />;

  if (!klass) {
    return (
      <main id="inhoud" className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-8" data-class-screen-picker>
        <HeaderLogo />
        <h1 className="text-3xl font-semibold">Welke klas?</h1>
        <p className="text-ink-soft">Kies de klas voor dit scherm. Bewaar daarna het adres als favoriet of startpagina.</p>
        <ul className="flex flex-wrap gap-3">
          {classes.map((c) => (
            <li key={c.id}>
              <Link href={`/klas/${token}?klas=${encodeURIComponent(c.id)}`} className="block rounded-xl bg-paper px-6 py-4 text-2xl font-semibold">
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
        {rooms.length > 0 && (
          <section className="flex flex-col gap-3" data-room-picker>
            <h2 className="text-2xl font-semibold">Of een lokaal</h2>
            <p className="text-ink-soft">Voor een scherm of tablet aan de deur: wie er vandaag in het lokaal les heeft en wanneer het vrij is.</p>
            <ul className="flex flex-wrap gap-2">
              {rooms.map((r) => (
                <li key={r.id}>
                  <Link href={`/klas/${token}?lokaal=${encodeURIComponent(r.id)}`} className="block rounded-xl bg-paper px-4 py-2 text-lg font-medium">
                    {r.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    );
  }

  const logo = await getSchoolLogo(school.organizationId);
  const schedules = await listSchedules(school.organizationId);
  const schedule = scheduleOn(schedules, date);
  const day = schedule
    ? classDay(
        data,
        schedule.placements,
        date,
        await getSubstitutionDay(school.organizationId, date),
        {
          activities: pruneActivityPlan(data, await getActivityPlan(school.organizationId)),
          exams: pruneExamPlan(data, await getExamPlan(school.organizationId)),
          pictos: school.pictos,
        },
        klass.id,
      )
    : null;
  // Toetsen en taken van vandaag uit de toetsenkalender (geen gegevens van leerlingen).
  const tests = day && !day.reason ? testsOf(await listClassTests(school.organizationId, date, date), klass.id, date) : [];

  return (
    <div className="flex min-h-screen flex-col gap-[2vw] px-[4vw] py-[2.5vw] text-[clamp(1rem,1.5vw,2.2rem)]" data-class-screen>
      <ScreenRefresh seconds={60} stamp={new Date().toISOString()} />
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-[2.4em] leading-none font-semibold tracking-tight">{klass.name}</h1>
          <p className="mt-2 text-[1.2em] first-letter:uppercase">{longDate(date)}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="text-[2.4em] leading-none font-semibold tabular-nums" aria-label={`Het is ${time}`}>
            {time}
          </p>
          <div className="flex items-center gap-3">
            <SchoolLogo src={logo} schoolName={school.schoolName} className="mr-3 h-[2em] max-w-[12em]" />
            <HeaderLogo />
          </div>
        </div>
      </header>
      {!day ? (
        <p className="text-[1.4em]">Er is nog geen gepubliceerd rooster.</p>
      ) : day.reason ? (
        <p className="rounded-2xl bg-paper px-[2vw] py-[1.5vw] text-[1.6em]" data-no-day>
          {day.reason}
        </p>
      ) : (
        <>
          {tests.length > 0 && (
            <p className="rounded-2xl bg-warn-bg px-[2vw] py-[1vw] text-[1.2em]" data-class-tests>
              <span className="font-semibold">{date === today ? "Vandaag" : "Deze dag"}:</span> {tests.map(testText).join(", ")}
            </p>
          )}
          <ClassDayList items={day.items} big />
          <NowMarker today={date === today} />
        </>
      )}
      <p className="mt-auto text-[0.8em] text-ink-soft">{school.schoolName}</p>
    </div>
  );
}

const toMinutes = (value: string) => {
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Wat er nu in het lokaal gebeurt, groot bovenaan het bordje. */
function NowBanner({ current, next }: { current: RoomDayItem | null; next: RoomDayItem | null }) {
  const busy = occupied(current);
  const line = current && busy ? roomLine(current).text : "";
  return (
    <section
      className={`flex flex-wrap items-center justify-between gap-x-8 gap-y-2 rounded-2xl px-[2vw] py-[1.5vw] ${busy ? "bg-ink text-paper" : "bg-good-bg text-good"}`}
      data-room-now={busy ? "bezet" : "vrij"}
    >
      <div>
        <p className="text-[2em] leading-tight font-semibold">{busy ? current!.title : current ? "Nu vrij" : "Geen les op dit moment"}</p>
        {line && <p className="text-[1.1em]">{line}</p>}
        {current && <p className="text-[1em] opacity-80">tot {current.end}</p>}
      </div>
      {next && (
        <p className="text-[1.1em]" data-room-next>
          Daarna om {next.start}: {next.kind === "vrij" ? "vrij" : next.title}
          {next.classes ? ` (${next.classes})` : ""}
        </p>
      )}
    </section>
  );
}

async function RoomScreen({
  token,
  school,
  roomId,
  date,
  today,
  time,
  hour,
}: {
  token: string;
  school: NonNullable<Awaited<ReturnType<typeof findClassScreen>>>;
  roomId: string;
  date: string;
  today: string;
  time: string;
  hour: string | string[] | undefined;
}) {
  const data = school.data;
  const logo = await getSchoolLogo(school.organizationId);
  const schedule = scheduleOn(await listSchedules(school.organizationId), date);
  const day = schedule
    ? roomDay(
        data,
        schedule.placements,
        date,
        await getSubstitutionDay(school.organizationId, date),
        {
          activities: pruneActivityPlan(data, await getActivityPlan(school.organizationId)),
          exams: pruneExamPlan(data, await getExamPlan(school.organizationId)),
          pictos: school.pictos,
          bookings: await listBookings(school.organizationId, date),
          care: careRoomSlots(pruneCarePlan(data, await getCarePlan(school.organizationId))),
        },
        roomId,
      )
    : null;
  // ?uur=10.30 doet alsof het dat uur is (om te testen), zoals op het digibord.
  const now = (typeof hour === "string" ? toMinutes(hour) : null) ?? toMinutes(time) ?? 0;
  const state = day && !day.reason && date === today ? roomNow(day.items, now) : null;
  const name = data.rooms.find((r) => r.id === roomId)?.name ?? "";

  return (
    <div className="flex min-h-screen flex-col gap-[2vw] px-[4vw] py-[2.5vw] text-[clamp(1rem,1.5vw,2.2rem)]" data-room-screen={name}>
      <ScreenRefresh seconds={60} stamp={new Date().toISOString()} />
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-[2.4em] leading-none font-semibold tracking-tight">{name}</h1>
          <p className="mt-2 text-[1.2em] first-letter:uppercase">{longDate(date)}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="text-[2.4em] leading-none font-semibold tabular-nums" aria-label={`Het is ${time}`}>
            {time}
          </p>
          <div className="flex items-center gap-3">
            <SchoolLogo src={logo} schoolName={school.schoolName} className="mr-3 h-[2em] max-w-[12em]" />
            <HeaderLogo />
          </div>
        </div>
      </header>
      {!day ? (
        <p className="text-[1.4em]">Er is nog geen gepubliceerd rooster.</p>
      ) : day.reason ? (
        <p className="rounded-2xl bg-paper px-[2vw] py-[1.5vw] text-[1.6em]" data-no-day>
          {day.reason}
        </p>
      ) : (
        <>
          {state && <NowBanner current={state.current} next={state.next} />}
          <RoomDayList items={day.items} />
          <NowMarker today={date === today} />
        </>
      )}
      <p className="mt-auto flex justify-between gap-4 text-[0.8em] text-ink-soft">
        <span>{school.schoolName}</span>
        <Link href={`/klas/${token}`} className="print:hidden">
          Ander lokaal
        </Link>
      </p>
    </div>
  );
}
