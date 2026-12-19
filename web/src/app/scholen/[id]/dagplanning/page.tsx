import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { ClassDayList } from "@/components/ClassDayList";
import { ClassScreenLink } from "@/components/ClassScreenLink";
import { ClassWeekGrid } from "@/components/ClassWeekGrid";
import { NowMarker } from "@/components/NowMarker";
import { PictoEditor } from "@/components/PictoEditor";
import { PrintButton } from "@/components/PrintButton";
import { TopBar } from "@/components/TopBar";
import { scheduleOn } from "@/lib/approval";
import { classDay, classWeek } from "@/lib/class-day";
import { pruneExamPlan } from "@/lib/exams";
import { longDate, parseIsoDate } from "@/lib/holidays";
import { can } from "@/lib/permissions";
import { subjectsOf } from "@/lib/pictos";
import { getActivityPlan } from "@/lib/server/activities";
import { getClassDisplay } from "@/lib/server/class-display";
import { getExamPlan } from "@/lib/server/exams";
import { getSchoolData, listSchedules } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";
import { getSubstitutionDay } from "@/lib/server/substitutions";
import { getTeacherLink } from "@/lib/server/teachers";
import { pruneActivityPlan } from "@/lib/activities";
import { dayIndexOf, nextSchoolDay, schoolOpen, weekOn } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

export const metadata: Metadata = { title: "Dagplanning · Roostr" };

export default function ClassDayPage({ params, searchParams }: PageProps<"/scholen/[id]/dagplanning">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <ClassDayContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const field = "rounded-lg border border-rule bg-paper px-3 py-2 font-normal outline-none focus:border-ink";
const tab = "rounded-md px-3 py-1.5 text-sm font-medium aria-[current]:bg-paper aria-[current]:shadow-sm";

async function ClassDayContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const session = await requireSession(`/scholen/${id}/dagplanning`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "lezen")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const school = stored.data;
  const display = await getClassDisplay(id);
  const activities = pruneActivityPlan(school, await getActivityPlan(id));
  const exams = pruneExamPlan(school, await getExamPlan(id));
  const schedules = await listSchedules(id);

  const today = dayOf(new Date());
  const isSchoolDay = (d: string) => dayIndexOf(school.grid, d) !== null && school.grid.periods.some((_, p) => schoolOpen(school, d, p));
  const asked = typeof query.datum === "string" && parseIsoDate(query.datum) ? query.datum : null;
  const date = asked ?? (isSchoolDay(today) ? today : nextSchoolDay(school, today));
  const week = query.weergave === "week";

  // De klas: gekozen, anders de eerste klas van de eigen lessen, anders de eerste klas.
  const linked = await getTeacherLink(id, session.user.id);
  const mine = linked ? school.lessons.filter((l) => l.teacher_ids.includes(linked)).flatMap((l) => l.class_ids) : [];
  const classes = [...school.classes].sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));
  // In de weekweergave kan "alle" klassen na elkaar tonen, elk op een eigen blad om af te drukken.
  const all = query.klas === "alle";
  const klass = classes.find((c) => c.id === query.klas) ?? classes.find((c) => mine.includes(c.id)) ?? classes[0];
  const schedule = scheduleOn(schedules, date);
  const href = (changes: Record<string, string | null>) => {
    const p = new URLSearchParams({ klas: klass?.id ?? "", datum: date, ...(week ? { weergave: "week" } : {}) });
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    return `/scholen/${id}/dagplanning?${p}`;
  };

  const day = klass && schedule && !week ? classDay(school, schedule.placements, date, await getSubstitutionDay(id, date), { activities, exams, pictos: display.pictos }, klass.id) : null;
  const weekGrids =
    schedule && week ? (all ? classes : klass ? [klass] : []).map((c) => ({ klass: c, cells: classWeek(school, schedule.placements, c.id, weekOn(school, date), display.pictos) })) : [];
  const abWeek = week ? weekOn(school, date) : null;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} active="dagplanning" />
      <main id="inhoud" className={`mx-auto w-full ${week ? "max-w-6xl" : "max-w-4xl"} p-6 print:max-w-none print:p-0`} data-dagplanning>
        <h1 className="text-3xl font-semibold tracking-tight print:hidden">Dagplanning</h1>
        <p className="mt-2 max-w-prose text-ink-soft print:hidden">
          De dag van een klas zoals de leerlingen hem zien: elk vak met een pictogram, de speeltijden en wanneer de dag gedaan is. Met
          de vervangingen, uitstappen en examens van die dag. Voor het bord in de klas, of om af te drukken.
        </p>

        {classes.length === 0 ? (
          <p className="mt-8 rounded-lg bg-mist px-4 py-3">Er zijn nog geen klassen. Voeg ze toe bij Gegevens.</p>
        ) : (
          <>
            <form className="mt-6 flex flex-wrap items-end gap-4 print:hidden" method="get">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Klas
                <select name="klas" defaultValue={all && week ? "alle" : klass?.id} className={field}>
                  {week && <option value="alle">Alle klassen</option>}
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Datum
                <input type="date" name="datum" defaultValue={date} className={field} />
              </label>
              {week && <input type="hidden" name="weergave" value="week" />}
              <button type="submit" className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
                Tonen
              </button>
            </form>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
              <nav className="inline-flex rounded-lg bg-mist p-1" aria-label="Weergave">
                <Link href={href({ weergave: null })} aria-current={!week ? "page" : undefined} className={tab}>
                  Dag
                </Link>
                <Link href={href({ weergave: "week" })} aria-current={week ? "page" : undefined} className={tab}>
                  Week
                </Link>
              </nav>
              <div className="flex flex-wrap gap-2">
                {!week && (
                  <>
                    <Link href={href({ datum: nextSchoolDay(school, date, -1) })} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)]">
                      Vorige lesdag
                    </Link>
                    <Link href={href({ datum: nextSchoolDay(school, date, 1) })} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)]">
                      Volgende lesdag
                    </Link>
                  </>
                )}
                <PrintButton />
              </div>
            </div>

            {!schedule ? (
              <p className="mt-8 rounded-lg bg-mist px-4 py-3">Er is nog geen gepubliceerd rooster: dan is er nog geen dagplanning.</p>
            ) : week && weekGrids.length > 0 ? (
              weekGrids.map(({ klass: c, cells }, i) => (
                <section key={c.id} className={`mt-8 ${i > 0 ? "print:break-before-page" : ""}`} aria-labelledby={`titel-${c.id}`} data-week-of={c.name}>
                  <h2 id={`titel-${c.id}`} className="text-2xl font-semibold">
                    Weekrooster {c.name}
                    {abWeek ? `, week ${abWeek}` : ""}
                  </h2>
                  <div className="mt-4">
                    <ClassWeekGrid days={school.grid.days} periods={school.grid.periods} cells={cells} closed={school.grid.closed} />
                  </div>
                </section>
              ))
            ) : day ? (
              <section className="mt-8" aria-labelledby="titel">
                <h2 id="titel" className="text-2xl font-semibold">
                  {klass!.name}, {longDate(date)}
                  {date === today && <span className="ml-2 text-base font-normal text-ink-soft">(vandaag)</span>}
                </h2>
                {day.reason ? (
                  <p className="mt-4 rounded-lg bg-mist px-4 py-3 text-lg" data-no-day>
                    {day.reason}
                  </p>
                ) : (
                  <div className="mt-4">
                    <ClassDayList items={day.items} />
                    <NowMarker today={date === today} />
                  </div>
                )}
              </section>
            ) : null}

            {klass && (
              <ClassScreenLink organizationId={id} token={display.screenToken} classId={klass.id} className={klass.name} canManage={can(membership.role, "rooster", "publiceren")} />
            )}
            {can(membership.role, "gegevens", "bewerken") && subjectsOf(school).length > 0 && <PictoEditor organizationId={id} subjects={subjectsOf(school)} choices={display.pictos} />}
          </>
        )}
        <div className="mt-12 print:hidden">
          <PoweredBy />
        </div>
      </main>
    </>
  );
}
