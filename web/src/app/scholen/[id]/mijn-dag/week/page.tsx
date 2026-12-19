import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { PrintButton } from "@/components/PrintButton";
import { OfflineReady } from "@/components/OfflineReady";
import { TopBar } from "@/components/TopBar";
import { parseIsoDate, weekdayNames } from "@/lib/holidays";
import { daySummary, type DayEntry, type MyDay } from "@/lib/my-day";
import { shiftWeeks, weekRangeText, weekSummaryText } from "@/lib/my-week";
import { can } from "@/lib/permissions";
import { getDailySchoolData } from "@/lib/server/activities";
import { myDays } from "@/lib/server/my-day";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";
import { dayIndexOf, weekDates } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Mijn week · Roostr" };

const navLink = "rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist";

export default function MyWeekPage({ params, searchParams }: PageProps<"/scholen/[id]/mijn-dag/week">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <MyWeek params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MyWeek({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/mijn-dag/week`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getDailySchoolData(id);
  if (!stored) notFound();
  const school = stored.data;

  const today = dayOf(new Date());
  const date = typeof query.datum === "string" && parseIsoDate(query.datum) ? query.datum : today;
  const dates = weekDates(school, date);

  // Zoals bij Mijn dag: wie het rooster publiceert, bekijkt de week van elke leerkracht; de anderen alleen de eigen week.
  const canPickAnyone = can(membership.role, "rooster", "publiceren");
  const own = await getTeacherLink(id, session.user.id);
  const wanted = typeof query.leerkracht === "string" && school.teachers.some((t) => t.id === query.leerkracht) ? query.leerkracht : null;
  const teacherId = canPickAnyone ? (wanted ?? own) : own && school.teachers.some((t) => t.id === own) ? own : null;
  const teacher = teacherId ? (school.teachers.find((t) => t.id === teacherId) ?? null) : null;
  const isOwn = teacherId !== null && teacherId === own;

  const days = teacherId ? await myDays(id, school, stored.activities, teacherId, dates) : new Map<string, MyDay | null>();
  const list = dates.map((d) => days.get(d) ?? null);
  const published = list.some((d) => d !== null);

  const link = (path: string, changes: Record<string, string>) => {
    const q = new URLSearchParams({ datum: date, ...(teacher && !isOwn ? { leerkracht: teacher.id } : {}), ...changes });
    return `/scholen/${id}/mijn-dag${path}?${q.toString()}`;
  };
  const thisWeek = weekDates(school, today).includes(date) || dates.includes(today);

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="mijn-dag" />
      <main id="inhoud" className="mx-auto w-full max-w-7xl p-6" data-my-week data-dates={dates.join(",")}>
        <OfflineReady renderedAt={new Date().toISOString()} what="Mijn week" />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">{!teacher || isOwn ? "Mijn week" : `De week van ${teacher.name}`}</h1>
            <p className="mt-1 text-lg">
              {weekRangeText(dates)}
              {thisWeek && <span className="ml-2 text-base text-ink-soft">(deze week)</span>}
            </p>
          </div>
          <nav className="flex flex-wrap items-center gap-2 text-sm print:hidden" aria-label="Week kiezen">
            <Link href={link("/week", { datum: shiftWeeks(date, -1) })} className={navLink}>
              Vorige week
            </Link>
            {!thisWeek && (
              <Link href={link("/week", { datum: today })} className={navLink}>
                Deze week
              </Link>
            )}
            <Link href={link("/week", { datum: shiftWeeks(date, 1) })} className={navLink}>
              Volgende week
            </Link>
            <Link href={link("", { datum: dates.includes(today) ? today : (dates[0] ?? date) })} className={navLink}>
              Per dag
            </Link>
          </nav>
        </div>

        {canPickAnyone && (
          <form className="mt-4 flex flex-wrap items-center gap-2 text-sm print:hidden" action={`/scholen/${id}/mijn-dag/week`}>
            <input type="hidden" name="datum" value={date} />
            <label className="flex items-center gap-2">
              De week bekijken van
              <select name="leerkracht" defaultValue={teacher?.id ?? ""} className="rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm">
                {!teacher && <option value="">Kies een leerkracht</option>}
                {school.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist">
              Tonen
            </button>
          </form>
        )}

        {!teacher ? (
          <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-not-linked>
            {canPickAnyone
              ? "Kies een leerkracht om de week te zien."
              : "Je account is nog niet aan een leerkracht uit het rooster gekoppeld. Vraag aan de roostermaker om dat op de pagina Team te doen."}
          </p>
        ) : !published ? (
          <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-no-published>
            Er is nog geen gepubliceerd rooster voor deze week.
          </p>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-lg font-semibold" data-week-summary>
                {weekSummaryText(list)}
              </p>
              <PrintButton />
            </div>
            <ol className="mt-4 grid gap-4 lg:grid-cols-5 print:grid-cols-5" aria-label="Dagen van de week">
              {dates.map((d, i) => (
                <DayColumn key={d} date={d} today={today} day={list[i]} href={link("", { datum: d })} weekday={weekdayNames[dayIndexOf(school.grid, d) ?? 0]} own={isOwn} />
              ))}
            </ol>
          </>
        )}
      </main>
      <PoweredBy />
    </>
  );
}

function DayColumn({ date, today, day, href, weekday, own }: { date: string; today: string; day: MyDay | null; href: string; weekday: string; own: boolean }) {
  const isToday = date === today;
  return (
    <li
      className={`flex flex-col rounded-xl bg-paper p-4 ${isToday ? "shadow-[inset_0_4px_0_var(--color-marker)]" : ""}`}
      data-week-day={date}
      aria-current={isToday ? "date" : undefined}
    >
      <h2 className="font-semibold">
        <Link href={href} className="underline-offset-2 hover:underline">
          <span className="capitalize">{weekday}</span> <span className="font-normal text-ink-soft">{Number(date.slice(8, 10))}/{Number(date.slice(5, 7))}</span>
          <span className="sr-only">{`${isToday ? " (vandaag)" : ""}, open de dag`}</span>
        </Link>
      </h2>
      {!day ? (
        <p className="mt-2 text-sm text-ink-soft">Nog geen rooster.</p>
      ) : day.closed ? (
        <p className="mt-2 text-sm text-ink-soft" data-week-closed>
          {day.closed}
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-soft">{daySummary(day)}</p>
          {day.absence && (
            <p className="mt-2 rounded-md bg-warn-bg px-2 py-1 text-sm" data-absent>
              {own ? "Je bent afwezig" : "Afwezig"}
              {day.absence.part ? ` in de ${day.absence.part}` : ", de hele dag"}
            </p>
          )}
          {day.entries.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {day.entries.map((e) => (
                <WeekEntry key={e.key} entry={e} />
              ))}
            </ul>
          )}
          {day.classPupils && day.classPupils.length > 0 && (
            <div className="mt-3 border-t border-rule pt-2 text-sm" data-week-class={day.classPupils.length}>
              <h3 className="text-xs font-medium text-ink-soft">{own ? "Uit je klas" : "Uit de klas"}</h3>
              <ul className="mt-1 flex flex-col gap-1">
                {day.classPupils.map((p) => (
                  <li key={`${p.label}-${p.classIds.join()}`} data-week-pupil={p.label}>
                    <span className="font-medium">{p.label}</span>
                    {p.classIds.length > 1 && <span className="text-ink-soft"> ({p.classes})</span>}
                    <span className="block text-xs text-ink-soft">{p.lines.join(" ")}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </li>
  );
}

function WeekEntry({ entry: e }: { entry: DayEntry }) {
  const off = e.status === "vervalt";
  const extra = e.status === "erbij";
  return (
    <li className={`rounded-md px-2 py-1 text-sm ${extra ? "bg-good-bg" : ""}`} data-entry={e.kind} data-status={e.status}>
      <span className="block text-xs text-ink-soft tabular-nums">{e.when}</span>
      <span className={`font-medium ${off ? "text-ink-soft line-through" : ""}`}>{e.title}</span>
      {e.place && <span className="text-ink-soft"> · {e.place}</span>}
      {off && <span className="block text-xs text-alarm">Valt weg</span>}
      {extra && <span className="block text-xs text-good">{e.kind === "overname" ? "Overname" : "Erbij"}</span>}
    </li>
  );
}
