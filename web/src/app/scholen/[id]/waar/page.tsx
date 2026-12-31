import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import { WhereFilter } from "@/components/WhereFilter";
import { pruneActivityPlan } from "@/lib/activities";
import { scheduleOn } from "@/lib/approval";
import { pruneCarePlan } from "@/lib/care";
import { pruneMeetingPlan } from "@/lib/meetings";
import { clock, ord } from "@/lib/class-day";
import { pruneExamPlan } from "@/lib/exams";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { periodTimes } from "@/lib/ical";
import { can } from "@/lib/permissions";
import { getStagePlan } from "@/lib/server/stages";
import { pruneStagePlan } from "@/lib/stages";
import { getActivityPlan } from "@/lib/server/activities";
import { getCarePlan } from "@/lib/server/care";
import { getMeetingPlan } from "@/lib/server/meetings";
import { getExamPlan } from "@/lib/server/exams";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getSubstitutionDay } from "@/lib/server/substitutions";
import { dayIndexOf, nextSchoolDay, schoolOpen } from "@/lib/substitutions";
import { brusselsMinutes, periodAt, whereAt, type WhereRow } from "@/lib/where-now";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Waar is wie? · Roostr" };

export default function WherePage({ params, searchParams }: PageProps<"/scholen/[id]/waar">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <Where params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Where({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/waar`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const data = stored.data;

  const today = dayOf(new Date());
  const isSchoolDay = (d: string) => dayIndexOf(data.grid, d) !== null && data.grid.periods.some((_, p) => schoolOpen(data, d, p));
  const asked = typeof query.datum === "string" && parseIsoDate(query.datum) ? query.datum : null;
  const date = asked ?? (isSchoolDay(today) ? today : nextSchoolDay(data, today));
  const askedPeriod = typeof query.lesuur === "string" && /^\d{1,2}$/.test(query.lesuur) ? Number(query.lesuur) - 1 : null;
  const now = date === today ? periodAt(data.grid, brusselsMinutes()) : null;
  const period = askedPeriod !== null && askedPeriod >= 0 && askedPeriod < data.grid.periods.length ? askedPeriod : (now?.period ?? 0);
  const times = periodTimes(data.grid.periods);
  const schedule = scheduleOn(await listSchedules(id), date);
  const open = schoolOpen(data, date, period);
  const at =
    schedule && open
      ? whereAt(
          data,
          schedule.placements,
          date,
          await getSubstitutionDay(id, date),
          {
            activities: pruneActivityPlan(data, await getActivityPlan(id)),
            exams: pruneExamPlan(data, await getExamPlan(id)),
            care: pruneCarePlan(data, await getCarePlan(id)),
            meetings: pruneMeetingPlan(data, await getMeetingPlan(id)),
            stages: pruneStagePlan(data, await getStagePlan(id)),
          },
          period,
        )
      : null;
  const href = (d: string, p: number | null) => `/scholen/${id}/waar?datum=${d}${p !== null ? `&lesuur=${p + 1}` : ""}`;
  const when = (p: number) => (times[p] ? `${clock(times[p]!.start)} tot ${clock(times[p]!.end)}` : "");

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="waar" />
      <main id="inhoud" className="mx-auto w-full max-w-7xl p-6" data-where={`${date}@${period + 1}`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Waar is wie?</h1>
            <p className="mt-1 text-ink-soft">
              <span className="first-letter:uppercase">{longDate(date)}</span>
              {date === today ? " (vandaag)" : ""}, {ord(period + 1)} lesuur {when(period) && `(${when(period)})`}
              {now && now.period === period && (now.during ? ", nu bezig" : ", straks")}
            </p>
          </div>
          <nav className="flex flex-wrap gap-2 text-sm print:hidden">
            <Link href={href(nextSchoolDay(data, date, -1), null)} className="rounded-md border border-rule px-3 py-1.5 font-medium hover:bg-mist">
              Vorige lesdag
            </Link>
            {date !== today && isSchoolDay(today) && (
              <Link href={href(today, null)} className="rounded-md border border-rule px-3 py-1.5 font-medium hover:bg-mist">
                Nu
              </Link>
            )}
            <Link href={href(nextSchoolDay(data, date, 1), null)} className="rounded-md border border-rule px-3 py-1.5 font-medium hover:bg-mist">
              Volgende lesdag
            </Link>
          </nav>
        </div>

        <ol className="mt-4 flex flex-wrap gap-1.5 print:hidden" aria-label="Lesuur">
          {data.grid.periods.map((_, p) => (
            <li key={p}>
              <Link
                href={href(date, p)}
                aria-current={p === period ? "true" : undefined}
                // Een lesuur zonder les (bv. woensdagnamiddag) schuin en met een rand, niet doorschijnend:
                // dat bleef te bleek om te lezen.
                className={`block rounded-md px-3 py-1.5 text-sm tabular-nums ${p === period ? "bg-ink font-semibold text-paper" : "bg-paper hover:bg-mist"} ${schoolOpen(data, date, p) ? "" : `italic ${p === period ? "" : "text-ink-soft shadow-[inset_0_0_0_1px_var(--color-rule)]"}`}`}
                title={when(p)}
              >
                {ord(p + 1)} lesuur
                {!schoolOpen(data, date, p) && <span className="sr-only"> (geen les)</span>}
              </Link>
            </li>
          ))}
        </ol>

        {!schedule ? (
          <p className="mt-6 rounded-xl bg-paper p-5">Er is nog geen gepubliceerd rooster.</p>
        ) : !open || !at ? (
          <p className="mt-6 rounded-xl bg-paper p-5" data-where-closed>
            Op dit lesuur is er geen les.
          </p>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
              <WhereFilter />
              <p className="text-sm text-ink-soft">Wat vandaag anders is dan het gewone rooster, staat met een gele streep. Een afwezigheid staat er zonder reden.</p>
            </div>
            <p hidden className="mt-4 rounded-xl bg-paper p-4 text-ink-soft" data-where-empty>
              Niets gevonden.
            </p>
            <div className="mt-4 grid gap-6 lg:grid-cols-2">
              <WhereTable title="Klassen" first="Klas" whoLabel="Bij wie" rows={at.classes} kind="klas" />
              <WhereTable title="Leerkrachten" first="Leerkracht" whoLabel="Klas" rows={at.teachers} kind="leerkracht" />
            </div>
          </>
        )}
      </main>
      <PoweredBy />
    </>
  );
}

function WhereTable({ title, first, whoLabel, rows, kind }: { title: string; first: string; whoLabel: string; rows: WhereRow[]; kind: "klas" | "leerkracht" }) {
  return (
    // Op een smal scherm schuift de tabel opzij: met het toetsenbord bereikbaar (tabIndex) en met een naam.
    <section className="overflow-x-auto rounded-xl bg-paper p-4" data-where-table={kind} tabIndex={0} aria-label={title}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="text-left text-ink-soft">
            <th className="py-1.5 pr-3 font-medium">{first}</th>
            <th className="py-1.5 pr-3 font-medium">Waar</th>
            <th className="py-1.5 pr-3 font-medium">Wat</th>
            <th className="py-1.5 font-medium">{whoLabel}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              className={`border-t border-rule ${r.changed ? "shadow-[inset_4px_0_0_var(--color-marker)]" : ""}`}
              data-search={[r.name, r.what, r.where, r.who].join(" ").toLowerCase()}
              data-where-row={r.name}
              data-kind={r.kind}
            >
              <td className="py-1.5 pr-3 pl-2 font-medium">{r.name}</td>
              <td className="py-1.5 pr-3 font-semibold">{r.where}</td>
              <td className={`py-1.5 pr-3 ${r.kind === "afwezig" ? "font-medium text-alarm" : r.kind === "vrij" || r.kind === "geen-les" ? "text-ink-soft" : ""}`}>{r.what}</td>
              <td className="py-1.5">{r.who}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
