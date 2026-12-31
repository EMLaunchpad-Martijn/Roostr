import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HeaderLogo, SchoolLogo } from "@/components/Brand";
import { ClassWeekGrid } from "@/components/ClassWeekGrid";
import { PictoIcon } from "@/components/Picto";
import { clock } from "@/lib/class-day";
import { testsOf, testText } from "@/lib/class-tests";
import { listClassTests } from "@/lib/server/class-tests";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { periodTimes } from "@/lib/ical";
import { defaultMonday, mondayIso, publicWeek, shiftWeek, type PublicWeek } from "@/lib/public-week";
import { isScreenToken } from "@/lib/screen";
import { getSchoolLogo } from "@/lib/server/logo";
import { findPublicTimetable } from "@/lib/server/public-timetable";
import { listSchedules } from "@/lib/server/schools";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = {
  title: "Weekrooster · Roostr",
  // Een geheime link: niet in zoekmachines en geen voorbeeld bij het delen.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PublicTimetablePage({ params, searchParams }: PageProps<"/rooster/[token]">) {
  return (
    <Suspense fallback={null}>
      <PublicTimetable params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PublicTimetable({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  const query = await searchParams;
  if (!isScreenToken(token)) notFound();
  const school = await findPublicTimetable(token);
  if (!school) notFound();
  const data = school.data;
  const logo = await getSchoolLogo(school.organizationId);
  const classes = [...data.classes].sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));
  const klass = classes.find((c) => c.id === query.klas);
  const today = dayOf(new Date());

  const header = (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4">
        <SchoolLogo src={logo} schoolName={school.schoolName} className="h-12 max-w-48" />
        <p className="text-lg font-medium">{school.schoolName}</p>
      </div>
    </header>
  );
  const footer = (
    <footer className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-6 text-sm text-ink-soft print:hidden">
      <p className="max-w-prose">Dit is het rooster zoals het gepland is. Een les die uitvalt of vervangen wordt, staat hier niet. Toetsen en taken komen uit de toetsenkalender van de school.</p>
      <div className="flex items-center gap-2">
        <HeaderLogo />
      </div>
    </footer>
  );

  if (!klass) {
    return (
      <main id="inhoud" className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-6 p-6" data-public-picker>
        {header}
        <h1 className="text-3xl font-semibold tracking-tight">Weekrooster</h1>
        <p className="text-ink-soft">Kies een klas.</p>
        <ul className="flex flex-wrap gap-3">
          {classes.map((c) => (
            <li key={c.id}>
              <Link href={`/rooster/${token}?klas=${encodeURIComponent(c.id)}`} className="block rounded-xl bg-paper px-5 py-3 text-xl font-semibold">
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
        {footer}
      </main>
    );
  }

  const asked = typeof query.week === "string" && parseIsoDate(query.week) ? mondayIso(query.week, today) : null;
  const monday = asked ?? defaultMonday(today);
  const week = publicWeek(data, await listSchedules(school.organizationId), klass.id, monday, { showTeachers: school.showTeachers, pictos: school.pictos ?? null });
  // Toetsen en taken uit de toetsenkalender, per dag (zonder leerkracht en zonder gegevens van leerlingen).
  const weekTests = await listClassTests(school.organizationId, week.days[0]?.date ?? monday, week.days.at(-1)?.date ?? monday);
  const tests = week.days.map((d) => testsOf(weekTests, klass.id, d.date).map(testText));
  const base = `/rooster/${token}?klas=${encodeURIComponent(klass.id)}`;
  const nav = "rounded-lg px-3 py-1.5 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:shadow-[inset_0_0_0_1px_var(--color-ink)]";

  return (
    <main id="inhoud" className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-5 p-4 sm:p-6" data-public-week={klass.name}>
      {header}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Weekrooster {klass.name}</h1>
          <p className="mt-1 text-ink-soft" data-public-monday={monday}>
            Week van {longDate(monday)}
            {week.week ? ` (week ${week.week})` : ""}
          </p>
        </div>
        <nav aria-label="Andere week" className="flex flex-wrap gap-2 print:hidden">
          <Link href={`${base}&week=${shiftWeek(monday, -1)}`} className={nav}>
            Vorige week
          </Link>
          {monday !== defaultMonday(today) && (
            <Link href={base} className={nav}>
              Deze week
            </Link>
          )}
          <Link href={`${base}&week=${shiftWeek(monday, 1)}`} className={nav}>
            Volgende week
          </Link>
          <Link href={`/rooster/${token}`} className={nav}>
            Andere klas
          </Link>
        </nav>
      </div>
      {!week.hasSchedule ? (
        <p className="rounded-xl bg-paper p-5" data-public-empty>
          Voor deze week is er nog geen gepubliceerd rooster.
        </p>
      ) : (
        <>
          <div className="hidden md:block print:block">
            <ClassWeekGrid days={week.days.map((d) => d.label)} periods={data.grid.periods} cells={week.cells} closed={data.grid.closed} notes={week.days.map((d) => d.note)} />
          </div>
          {tests.some((t) => t.length > 0) && (
            <section className="hidden rounded-xl bg-paper p-5 md:block print:block" aria-labelledby="toetsen" data-public-tests>
              <h2 id="toetsen" className="text-lg font-semibold">
                Toetsen en taken
              </h2>
              <ul className="mt-2 flex flex-col gap-1">
                {week.days.map((d, i) =>
                  tests[i].length > 0 ? (
                    <li key={d.date}>
                      <span className="inline-block font-medium first-letter:uppercase">{d.label}</span>: {tests[i].join(", ")}
                    </li>
                  ) : null,
                )}
              </ul>
            </section>
          )}
          <DayList week={week} periods={data.grid.periods} tests={tests} />
        </>
      )}
      {footer}
    </main>
  );
}

/** Op een telefoon: de dagen onder elkaar, met alleen de lesuren waarop er les is. */
function DayList({ week, periods, tests }: { week: PublicWeek; periods: string[]; tests: string[][] }) {
  const times = periodTimes(periods);
  return (
    <div className="flex flex-col gap-4 md:hidden print:hidden" data-public-days>
      {week.days.map((day, d) => {
        const hours = week.cells[d].map((cell, p) => ({ cell, p })).filter((h) => h.cell.length > 0);
        return (
          <section key={day.date} className="rounded-xl bg-paper p-4" aria-labelledby={`dag-${day.date}`}>
            <h2 id={`dag-${day.date}`} className="text-lg font-semibold first-letter:uppercase">
              {day.label}
            </h2>
            {day.note && <p className="text-sm text-ink-soft">{day.note}</p>}
            {tests[d].length > 0 && (
              <p className="mt-1 text-sm" data-public-day-tests>
                <span className="font-medium">Toetsen en taken:</span> {tests[d].join(", ")}
              </p>
            )}
            {hours.length === 0 ? (
              <p className="mt-2 text-sm text-ink-soft">Geen les</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {hours.map(({ cell, p }) => (
                  <li key={p} className="flex items-start gap-3">
                    <span className="w-12 shrink-0 pt-1 text-sm text-ink-soft tabular-nums">{times[p] ? clock(times[p]!.start) : periods[p]}</span>
                    <div className="flex flex-col gap-1.5">
                      {cell.map((c) => (
                        <div key={c.subject} className="flex items-center gap-2">
                          <PictoIcon picto={c.picto} text={c.text} size={1.75} />
                          <div className="text-sm leading-tight">
                            <div className="font-semibold">{c.subject}</div>
                            <div className="text-ink-soft">{[c.teacher, c.room].filter(Boolean).join(", ")}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
