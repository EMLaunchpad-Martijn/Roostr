import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { LessonLossActions } from "@/components/LessonLossActions";
import { TopBar } from "@/components/TopBar";
import { scheduleOn } from "@/lib/approval";
import { pruneExamPlan } from "@/lib/exams";
import { addDays, isoDate, longDate, parseIsoDate } from "@/lib/holidays";
import { lessonLoss, lossShare, lostHours, MAX_LOSS_DAYS, type LossCounts, type LossRow } from "@/lib/lesson-loss";
import { can } from "@/lib/permissions";
import { getDailySchoolData } from "@/lib/server/activities";
import { getExamPlan } from "@/lib/server/exams";
import { listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { listSubstitutionDays } from "@/lib/server/substitutions";
import { schoolYearStart } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Lesuitval · Roostr" };

export default function LessonLossPage({ params, searchParams }: PageProps<"/scholen/[id]/vervangingen/overzicht">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <LessonLossContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const field = "rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink";
const num = "px-3 py-1.5 text-right tabular-nums";

function Table({ id, first, rows, total }: { id: string; first: string; rows: LossRow[]; total?: LossCounts }) {
  const line = (label: string, c: LossCounts, strong = false) => (
    <tr key={label} className={`border-t border-rule ${strong ? "font-semibold" : ""}`} data-loss-row={label} data-lost={lostHours(c)}>
      <th scope="row" className="py-1.5 pr-3 text-left font-medium whitespace-nowrap">
        {label}
      </th>
      <td className={num}>{c.planned}</td>
      <td className={num}>{c.affected}</td>
      <td className={num}>{c.vervanger}</td>
      <td className={num}>{c.opvang}</td>
      <td className={num}>{c.vervalt}</td>
      <td className={num}>{c.open}</td>
      <td className={`${num} font-semibold`}>{lostHours(c)}</td>
      <td className={num}>{lossShare(c)}</td>
    </tr>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[46rem] text-sm" data-loss-table={id}>
        <thead>
          <tr className="text-left text-ink-soft">
            <th className="py-1.5 pr-3 font-medium">{first}</th>
            <th className={`${num} font-medium`}>Gepland</th>
            <th className={`${num} font-medium`}>Met afwezige</th>
            <th className={`${num} font-medium`}>Vervanger of collega</th>
            <th className={`${num} font-medium`}>Studie of opvang</th>
            <th className={`${num} font-medium`}>Valt weg</th>
            <th className={`${num} font-medium`}>Niet geregeld</th>
            <th className={`${num} font-medium`}>Verloren</th>
            <th className={`${num} font-medium`}>Aandeel</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => line(r.label, r.counts))}
          {total && line("Totaal", total, true)}
        </tbody>
      </table>
    </div>
  );
}

async function LessonLossContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/vervangingen/overzicht`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "publiceren")) notFound();
  const stored = await getDailySchoolData(id);
  if (!stored) notFound();
  const school = stored.data;

  const today = dayOf(new Date());
  const date = (key: string) => (typeof query[key] === "string" && parseIsoDate(query[key] as string) ? (query[key] as string) : null);
  const from = date("van") ?? schoolYearStart(today);
  const maxUntil = isoDate(addDays(parseIsoDate(from)!, MAX_LOSS_DAYS - 1));
  const askedUntil = date("tot") ?? today;
  const until = askedUntil > maxUntil ? maxUntil : askedUntil < from ? from : askedUntil;

  const schedules = await listSchedules(id);
  const anyPublished = schedules.some((s) => s.status === "gepubliceerd");
  const days = await listSubstitutionDays(id, from, until);
  const loss = lessonLoss(school, (d) => scheduleOn(schedules, d)?.placements ?? [], days, from, until, pruneExamPlan(school, await getExamPlan(id)));
  const t = loss.total;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="vervangingen" />
      <main id="inhoud" className="mx-auto w-full max-w-5xl p-6 print:max-w-none print:p-0" data-lesson-loss>
        <p className="text-sm print:hidden">
          <Link href={`/scholen/${id}/vervangingen`} className="underline underline-offset-2">
            Terug naar Vervangingen
          </Link>
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Lesuitval</h1>
        <p className="mt-2 max-w-prose text-ink-soft print:hidden">
          Hoeveel lesuren er niet door de eigen leerkracht gegeven werden en wat ermee gebeurde, tegenover wat het rooster plande.
          Verloren zijn de uren met studie of opvang, de lessen die wegvielen en wat niet geregeld werd. Er staat bewust niet bij
          wie afwezig was.
        </p>

        <form className="mt-6 flex flex-wrap items-end gap-4 print:hidden" method="get">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Van
            <input type="date" name="van" defaultValue={from} className={field} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Tot en met
            <input type="date" name="tot" defaultValue={until} className={field} />
          </label>
          <button type="submit" className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
            Tonen
          </button>
        </form>

        {!anyPublished ? (
          <p className="mt-8 rounded-lg bg-mist px-4 py-3">Er is nog geen gepubliceerd rooster: dan is er nog geen lesuitval te tellen.</p>
        ) : (
          <>
            <div className="mt-8 flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-xl font-semibold">
                Van {longDate(from)} tot en met {longDate(until)}
              </h2>
              <LessonLossActions loss={loss} title={`Lesuitval ${membership.schoolName}, ${longDate(from)} tot ${longDate(until)}`} file={`${membership.schoolName}-lesuitval`} />
            </div>
            <p className="mt-3 max-w-prose text-lg" data-loss-summary data-lost={lostHours(t)} data-affected={t.affected}>
              {t.affected === 0
                ? `Geen enkel lesuur met een afwezige leerkracht, op ${t.planned} geplande lesuren.`
                : `${t.affected} van de ${t.planned} geplande lesuren hadden een afwezige leerkracht, op ${loss.daysWithAbsences} ${loss.daysWithAbsences === 1 ? "lesdag" : "lesdagen"}. Een vervanger of collega gaf er ${t.vervanger}; ${lostHours(t)} ${lostHours(t) === 1 ? "ging" : "gingen"} verloren (${lossShare(t)} van alle lesuren).`}
            </p>
            {loss.months.length > 0 && (
              <section className="mt-8 rounded-xl bg-paper p-6 print:break-inside-avoid" aria-labelledby="per-maand">
                <h3 id="per-maand" className="font-semibold">
                  Per maand
                </h3>
                <div className="mt-3">
                  <Table id="maand" first="Maand" rows={loss.months} total={t} />
                </div>
              </section>
            )}
            {loss.classes.length > 0 && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:break-inside-avoid" aria-labelledby="per-klas">
                <h3 id="per-klas" className="font-semibold">
                  Per klas
                </h3>
                <p className="mt-1 text-sm text-ink-soft">Een les met meerdere klassen telt bij elke klas; keuzevakken die tegelijk lopen, tellen elk apart.</p>
                <div className="mt-3">
                  <Table id="klas" first="Klas" rows={loss.classes} />
                </div>
              </section>
            )}
            {loss.subjects.length > 0 && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:break-inside-avoid" aria-labelledby="per-vak">
                <h3 id="per-vak" className="font-semibold">
                  Per vak
                </h3>
                <p className="mt-1 text-sm text-ink-soft">Het vak met de meeste verloren lesuren eerst.</p>
                <div className="mt-3">
                  <Table id="vak" first="Vak" rows={loss.subjects} />
                </div>
              </section>
            )}
          </>
        )}
        <div className="mt-12 print:hidden">
          <PoweredBy />
        </div>
      </main>
    </>
  );
}
