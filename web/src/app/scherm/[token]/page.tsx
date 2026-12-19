import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HeaderLogo, SchoolLogo } from "@/components/Brand";
import { ScreenRefresh } from "@/components/ScreenRefresh";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { isScreenToken, screenActivities, screenBoard, screenStatusLabels, type ScreenActivity, type ScreenBoard } from "@/lib/screen";
import { getDutyPlan } from "@/lib/server/duties";
import { getSchoolLogo } from "@/lib/server/logo";
import { findScreenSchool } from "@/lib/server/screen";
import { getActivityPlan } from "@/lib/server/activities";
import { pruneActivityPlan, withActivities } from "@/lib/activities";
import { listSchedules } from "@/lib/server/schools";
import { scheduleOn } from "@/lib/approval";
import { getSubstitutionDay } from "@/lib/server/substitutions";
import { dayIndexOf, nextSchoolDay, schoolOpen } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = {
  title: "Vervangingen · Roostr",
  // Een geheime link: niet in zoekmachines en geen voorbeeld bij het delen.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ScreenPage({ params, searchParams }: PageProps<"/scherm/[token]">) {
  return (
    <Suspense fallback={null}>
      <Screen params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Screen({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  const query = await searchParams;
  if (!isScreenToken(token)) notFound();
  const school = await findScreenSchool(token);
  if (!school) notFound();
  // Een uitstap of sportdag: de lessen van de klassen die meegaan, vallen weg.
  const activityPlan = pruneActivityPlan(school.data, await getActivityPlan(school.organizationId));
  const data = withActivities(school.data, activityPlan);
  const isSchoolDay = (d: string) => dayIndexOf(data.grid, d) !== null && data.grid.periods.some((_, p) => schoolOpen(data, d, p));
  const today = dayOf(new Date());
  // Met ?datum= toont het scherm die dag (om vooraf te bekijken); anders vandaag of de eerstvolgende lesdag.
  const asked = typeof query.datum === "string" && parseIsoDate(query.datum) ? query.datum : null;
  const start = asked ?? today;
  const first = isSchoolDay(start) ? start : nextSchoolDay(data, start);
  const second = nextSchoolDay(data, first);
  const schedules = await listSchedules(school.organizationId);
  // Met een roosterwissel: per dag het rooster dat dan geldt.
  const published = scheduleOn(schedules, first);
  const plan = await getDutyPlan(school.organizationId);
  const boards = published
    ? await Promise.all([first, second].map(async (date) => ({
          date,
          board: screenBoard(data, (scheduleOn(schedules, date) ?? published).placements, date, await getSubstitutionDay(school.organizationId, date), plan),
          activities: screenActivities(data, activityPlan, date),
        })))
    : [];
  const logo = await getSchoolLogo(school.organizationId);
  const time = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", hour: "2-digit", minute: "2-digit" }).format(new Date());

  return (
    <div className="flex min-h-screen flex-col gap-8 px-[4vw] py-[3vw] text-[clamp(1rem,1.4vw,2rem)]" data-screen>
      <ScreenRefresh seconds={60} stamp={new Date().toISOString()} />
      <header className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <SchoolLogo src={logo} schoolName={school.schoolName} className="mr-3 h-[2.6em] max-w-[14em]" />
          <HeaderLogo />
        </div>
        <p className="text-ink-soft">
          {school.schoolName}, bijgewerkt om {time}
        </p>
      </header>
      {!published ? (
        <p className="text-[1.4em]">Er is nog geen gepubliceerd rooster.</p>
      ) : (
        boards.map(({ date, board, activities }, i) => <Day key={date} date={date} board={board} activities={activities} today={date === today} big={i === 0} />)
      )}
    </div>
  );
}

function Day({ date, board, activities, today, big }: { date: string; board: ScreenBoard; activities: ScreenActivity[]; today: boolean; big: boolean }) {
  return (
    <section className={big ? "" : "opacity-80"} aria-labelledby={`dag-${date}`} data-screen-day={date}>
      <h1 id={`dag-${date}`} className={`font-semibold tracking-tight first-letter:uppercase ${big ? "text-[2.4em]" : "text-[1.5em]"}`}>
        {today ? "Vandaag, " : ""}
        {longDate(date)}
      </h1>
      {activities.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 text-[1.1em]" data-screen-activities>
          {activities.map((a) => (
            <li key={a.key} className="border-l-4 border-[#1d7f95] pl-[0.75em]">
              <span className="font-semibold">{a.name}</span>, {a.part}
              {a.classes && <>: {a.classes} {a.classes.includes(",") ? "gaan" : "gaat"} mee</>}
              {a.companions && <span className="text-ink-soft">, begeleiding door {a.companions}</span>}
            </li>
          ))}
        </ul>
      )}
      {board.absent.length === 0 ? (
        <p className="mt-2 text-[1.2em] text-ink-soft">Geen vervangingen.</p>
      ) : (
        <>
          <p className="mt-2 text-[1.1em]" data-screen-absent>
            Afwezig: {board.absent.join(", ")}
          </p>
          {board.rows.length > 0 && (
            <table className="mt-4 w-full border-collapse rounded-2xl bg-paper text-left">
              <thead className="text-[0.8em] text-ink-soft">
                <tr>
                  <th className="px-[1.25em] py-[0.75em] font-medium">Wanneer</th>
                  <th className="px-[1.25em] py-[0.75em] font-medium">Klas en vak</th>
                  <th className="px-[1.25em] py-[0.75em] font-medium">Lokaal</th>
                  <th className="px-[1.25em] py-[0.75em] font-medium">Voor</th>
                  <th className="px-[1.25em] py-[0.75em] font-medium">Wat</th>
                </tr>
              </thead>
              <tbody>
                {board.rows.map((r) => (
                  <tr key={r.key} className="border-t border-rule" data-screen-row={r.status}>
                    <td className="px-[1em] py-[0.6em] whitespace-nowrap tabular-nums">{r.when}</td>
                    <td className="px-[1em] py-[0.6em] font-semibold">{r.what}</td>
                    <td className="px-[1em] py-[0.6em]">{r.room}</td>
                    <td className="px-[1em] py-[0.6em] text-ink-soft">{r.absent}</td>
                    <td className={`px-[1em] py-[0.6em] ${r.status === "open" ? "font-semibold text-alarm" : r.status === "vervalt" ? "text-ink-soft" : ""}`}>
                      {screenStatusLabels[r.status]}
                      {r.who && <span className="font-semibold"> {r.who}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
