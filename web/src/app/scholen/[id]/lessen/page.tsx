import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { LessonCountActions } from "@/components/LessonCountActions";
import { TopBar } from "@/components/TopBar";
import { addDays, isoDate, longDate, parseIsoDate, schoolYearStart } from "@/lib/holidays";
import { countLessons, lastDayBeforeBreak, MAX_COUNT_DAYS, monthLabel, nextExamDay } from "@/lib/lesson-count";
import { scheduleOn } from "@/lib/approval";
import { can } from "@/lib/permissions";
import { pruneExamPlan } from "@/lib/exams";
import { getDailySchoolData } from "@/lib/server/activities";
import { getExamPlan } from "@/lib/server/exams";
import { listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getTeacherLink } from "@/lib/server/teachers";
import { nextSchoolDay } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Lessen tellen · Roostr" };

export default function LessonCountPage({ params, searchParams }: PageProps<"/scholen/[id]/lessen">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <LessonCountContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const field = "rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink";

async function LessonCountContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/lessen`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getDailySchoolData(id);
  if (!stored) notFound();
  // Met de activiteiten erbij: een uitstap van de klas telt niet als les.
  const school = stored.data;
  const schedules = await listSchedules(id);
  const published = schedules.find((s) => s.status === "gepubliceerd") ?? null;
  const exams = pruneExamPlan(school, await getExamPlan(id));

  const today = dayOf(new Date());
  const yearEnd = `${schoolYearStart(new Date(`${today}T12:00:00Z`)) + 1}-06-30`;
  const date = (key: string) => (typeof query[key] === "string" && parseIsoDate(query[key] as string) ? (query[key] as string) : null);
  const from = date("van") ?? today;
  const maxUntil = isoDate(addDays(parseIsoDate(from)!, MAX_COUNT_DAYS - 1));
  const askedUntil = date("tot") ?? yearEnd;
  const until = askedUntil > maxUntil ? maxUntil : askedUntil;

  // Voor wie tellen: een leerkracht ("l:<id>") of een klas ("k:<id>"); standaard de eigen lessen.
  const linked = await getTeacherLink(id, session.user.id);
  const myTeacherId = linked && school.teachers.some((t) => t.id === linked) ? linked : null;
  const raw = typeof query.voor === "string" ? query.voor : "";
  const [kind, who] = [raw.slice(0, 2), raw.slice(2)];
  const teacher = kind === "l:" ? school.teachers.find((t) => t.id === who) : !raw && myTeacherId ? school.teachers.find((t) => t.id === myTeacherId) : undefined;
  const klass = kind === "k:" ? school.classes.find((c) => c.id === who) : !teacher ? school.classes[0] : undefined;
  const voor = teacher ? `l:${teacher.id}` : klass ? `k:${klass.id}` : "";
  const subject = teacher?.name ?? klass?.name ?? "";

  const count = published ? countLessons(school, (d) => scheduleOn(schedules, d)?.placements ?? [], from, until, { teacherId: teacher?.id ?? null, classId: klass?.id ?? null }, exams) : null;
  const withYear = count ? new Set(count.months.map((m) => m.slice(0, 4))).size > 1 : false;

  // Snelle keuzes voor de einddatum.
  const examDay = nextExamDay(exams, from);
  // De laatste lesdag voor de eerste examendag (niet de zondag ervoor).
  const lastBefore = examDay ? nextSchoolDay(school, examDay, -1) : null;
  const beforeExams = lastBefore && lastBefore >= from ? lastBefore : null;
  const beforeBreak = lastDayBeforeBreak(school, from, yearEnd);
  const href = (tot: string) => `/scholen/${id}/lessen?${new URLSearchParams({ voor, van: from, tot })}`;
  const quick = [
    beforeBreak && { label: "Tot de volgende vakantie of vrije dag", tot: beforeBreak },
    beforeExams && { label: "Tot de examens", tot: beforeExams },
    { label: "Tot het einde van het schooljaar", tot: yearEnd },
  ].filter((q): q is { label: string; tot: string } => !!q);

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="kalender" />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0" data-lesson-count>
        <h1 className="text-3xl font-semibold tracking-tight">Lessen tellen</h1>
        <p className="mt-2 max-w-prose text-ink-soft print:hidden">
          Hoeveel lessen van elk vak er echt zijn tussen twee datums, volgens het gepubliceerde rooster. Vakanties, vrije dagen,
          uitstappen van de klas, de A- en B-week en examendagen van de klas tellen niet als les. Handig voor je jaarplanning.
        </p>

        <form className="mt-6 flex flex-wrap items-end gap-4 print:hidden" method="get">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Voor wie
            <select name="voor" defaultValue={voor} className={field}>
              <optgroup label="Leerkrachten">
                {[...school.teachers]
                  .sort((a, b) => a.name.localeCompare(b.name, "nl"))
                  .map((t) => (
                    <option key={t.id} value={`l:${t.id}`}>
                      {t.name}
                      {t.id === myTeacherId ? " (ik)" : ""}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Klassen">
                {school.classes.map((c) => (
                  <option key={c.id} value={`k:${c.id}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Van
            <input type="date" name="van" defaultValue={from} className={field} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Tot en met
            <input type="date" name="tot" defaultValue={until} className={field} />
          </label>
          <button type="submit" className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
            Tellen
          </button>
        </form>
        <nav className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm print:hidden" aria-label="Snel kiezen">
          {quick.map((q) => (
            <Link key={q.label} href={href(q.tot)} aria-current={q.tot === until ? "true" : undefined} className="underline underline-offset-2 aria-[current]:font-semibold aria-[current]:no-underline">
              {q.label}
            </Link>
          ))}
        </nav>

        {!published || !count ? (
          <p className="mt-8 rounded-lg bg-mist px-4 py-3">Er is nog geen gepubliceerd rooster: dan valt er nog niets te tellen.</p>
        ) : (
          <section className="mt-8" aria-labelledby="telling">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="telling" className="text-xl font-semibold">
                  {subject}: van {longDate(from)} tot en met {longDate(until)}
                </h2>
                <p className="mt-1 text-sm text-ink-soft" data-school-days={count.schoolDays}>
                  {count.schoolDays === 1 ? "1 lesdag" : `${count.schoolDays} lesdagen`} in die periode.
                  {askedUntil > maxUntil ? ` Roostr telt hoogstens ${MAX_COUNT_DAYS} dagen.` : ""}
                </p>
              </div>
              <LessonCountActions count={count} title={`Lessen ${subject}, ${longDate(from)} tot ${longDate(until)}`} file={`${membership.schoolName}-lessen-${subject}`} />
            </div>
            {count.rows.length === 0 ? (
              <p className="mt-4 text-ink-soft">Geen lesopdrachten voor {subject}.</p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-lg bg-paper shadow-[inset_0_0_0_1px_var(--color-rule)]">
                <table className="w-full border-collapse text-left text-sm tabular-nums">
                  <thead className="text-ink-soft">
                    <tr>
                      <th className="px-4 py-2.5 font-medium whitespace-nowrap">Vak en klas</th>
                      <th className="px-3 py-2.5 text-right font-medium">Per week</th>
                      {count.months.map((m) => (
                        <th key={m} className="px-3 py-2.5 text-right font-medium">
                          {monthLabel(m, withYear)}
                        </th>
                      ))}
                      <th className="px-4 py-2.5 text-right font-semibold text-ink">Totaal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {count.rows.map((r) => (
                      <tr key={r.lessonId} className="border-t border-rule" data-count-row={r.label} data-total={r.total}>
                        <td className="px-4 py-2 font-medium whitespace-nowrap">
                          {r.label}
                          {r.week && <span className="font-normal text-ink-soft"> (week {r.week})</span>}
                        </td>
                        <td className="px-3 py-2 text-right text-ink-soft">{r.perWeek}</td>
                        {r.perMonth.map((n, i) => (
                          <td key={count.months[i]} className={`px-3 py-2 text-right ${n === 0 ? "text-ink-soft" : ""}`}>
                            {n}
                          </td>
                        ))}
                        <td className="px-4 py-2 text-right font-semibold">{r.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}
