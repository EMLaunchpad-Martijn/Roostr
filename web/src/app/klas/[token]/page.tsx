import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HeaderLogo } from "@/components/Brand";
import { ClassDayList } from "@/components/ClassDayList";
import { NowMarker } from "@/components/NowMarker";
import { ScreenRefresh } from "@/components/ScreenRefresh";
import { pruneActivityPlan } from "@/lib/activities";
import { scheduleOn } from "@/lib/approval";
import { classDay } from "@/lib/class-day";
import { pruneExamPlan } from "@/lib/exams";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { isScreenToken } from "@/lib/screen";
import { getActivityPlan } from "@/lib/server/activities";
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

  if (!klass) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-8" data-class-screen-picker>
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
      </main>
    );
  }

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

  return (
    <div className="flex min-h-screen flex-col gap-[2vw] px-[4vw] py-[2.5vw] text-[clamp(1rem,1.5vw,2.2rem)]" data-class-screen>
      <ScreenRefresh seconds={60} />
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="text-[2.4em] leading-none font-semibold tracking-tight">{klass.name}</h1>
          <p className="mt-2 text-[1.2em] first-letter:uppercase">{longDate(date)}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="text-[2.4em] leading-none font-semibold tabular-nums" aria-label={`Het is ${time}`}>
            {time}
          </p>
          <HeaderLogo />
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
          <ClassDayList items={day.items} big />
          <NowMarker today={date === today} />
        </>
      )}
      <p className="mt-auto text-[0.8em] text-ink-soft">{school.schoolName}</p>
    </div>
  );
}
