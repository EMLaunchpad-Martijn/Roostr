import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PoweredBy } from "@/components/Brand";
import { AssignmentActions } from "@/components/AssignmentActions";
import { TopBar } from "@/components/TopBar";
import { assignments, loadLabel, type TeacherAssignment } from "@/lib/assignments";
import { pruneCarePlan } from "@/lib/care";
import { cleanDutyPlan } from "@/lib/duties";
import { can } from "@/lib/permissions";
import { getCarePlan } from "@/lib/server/care";
import { getDutyPlan } from "@/lib/server/duties";
import { getSchoolData } from "@/lib/server/schools";
import { getMembership, requireSession } from "@/lib/server/session";

export const metadata: Metadata = { title: "Lesverdeling · Roostr" };

export default function AssignmentsPage({ params }: PageProps<"/scholen/[id]/lesverdeling">) {
  return (
    <Suspense fallback={<div className="h-14 border-b border-rule bg-paper" />}>
      <AssignmentsView params={params} />
    </Suspense>
  );
}

const stateStyle: Record<string, string> = { over: "text-alarm", under: "", ok: "text-good" };

async function AssignmentsView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession(`/scholen/${id}/lesverdeling`);
  const membership = await getMembership(id, session.user.id);
  if (!membership || !can(membership.role, "rooster", "publiceren")) notFound();
  const stored = await getSchoolData(id);
  if (!stored) notFound();
  const data = stored.data;
  const duties = cleanDutyPlan(data, await getDutyPlan(id));
  const a = assignments(data, duties.ok ? duties.value : null, pruneCarePlan(data, await getCarePlan(id)));
  const withTarget = a.teachers.filter((t) => t.target !== null).length;

  return (
    <>
      <TopBar userName={session.user.name} school={{ id, name: membership.schoolName }} />
      <main id="inhoud" className="mx-auto w-full max-w-6xl p-6 print:max-w-none print:p-0" data-assignments>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm print:hidden">
              <Link href={`/scholen/${id}`} className="underline underline-offset-2">
                Terug naar het rooster
              </Link>
            </p>
            <h1 className="mt-1 text-2xl font-semibold">Lesverdeling</h1>
            <p className="mt-1 max-w-prose text-ink-soft">
              Wie welke lessen geeft, tegenover de opdracht, met de toezichten en de begeleiding van leerlingen. Druk af om elke
              leerkracht haar of zijn opdracht te geven: elke leerkracht komt op een eigen stuk van het blad. De opdracht vul je in bij
              Gegevens, Leerkrachten.
            </p>
          </div>
          <AssignmentActions assignments={a} title={`Lesverdeling ${membership.schoolName}`} file={`lesverdeling ${membership.schoolName}`} />
        </div>

        <section className="mt-6 grid gap-3 sm:grid-cols-4 print:hidden" data-assignment-totals>
          <Fact label="Lesuren van alle leerkrachten" value={String(a.totals.hours)} detail={withTarget > 0 ? `opdrachten samen: ${a.totals.target}` : "nog geen opdrachten ingevuld"} />
          <Fact label="Meer dan de opdracht" value={String(a.totals.over)} detail={a.totals.over === 1 ? "leerkracht" : "leerkrachten"} alarm={a.totals.over > 0} />
          <Fact label="Minder dan de opdracht" value={String(a.totals.under)} detail={a.totals.under === 1 ? "leerkracht" : "leerkrachten"} />
          <Fact label="Lesuren zonder leerkracht" value={String(a.totals.withoutTeacher)} detail="per week" alarm={a.totals.withoutTeacher > 0} />
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold print:hidden">Per leerkracht</h2>
          {a.teachers.length === 0 ? (
            <p className="mt-2 text-ink-soft">Nog geen leerkrachten. Voeg ze toe bij Gegevens.</p>
          ) : (
            <div className="mt-3 grid gap-4 lg:grid-cols-2 print:block">
              {a.teachers.map((t) => (
                <TeacherCard key={t.id} t={t} school={membership.schoolName} />
              ))}
            </div>
          )}
        </section>

        <section className="mt-8 print:break-before-page">
          <h2 className="text-lg font-semibold">Per klas</h2>
          <div className="mt-3 overflow-x-auto rounded-xl bg-paper p-4" tabIndex={0} aria-label="Per klas">
            <table className="w-full text-sm" data-assignment-classes>
              <thead>
                <tr className="text-left text-ink-soft">
                  <th className="py-1.5 pr-3 font-medium">Klas</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Lesuren</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Lesuren op school</th>
                  <th className="py-1.5 font-medium">Zonder leerkracht</th>
                </tr>
              </thead>
              <tbody>
                {a.classes.map((c) => (
                  <tr key={c.id} className="border-t border-rule" data-assignment-class={c.name}>
                    <td className="py-1.5 pr-3 font-medium">{c.name}</td>
                    <td className={`py-1.5 pr-3 text-right tabular-nums ${c.hours > c.open ? "font-semibold text-alarm" : ""}`}>{c.hours}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-ink-soft">{c.open}</td>
                    <td className={`py-1.5 ${c.withoutTeacher.length > 0 ? "font-medium text-alarm" : "text-ink-soft"}`}>{c.withoutTeacher.join(", ") || "alles verdeeld"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <div className="print:hidden">
        <PoweredBy />
      </div>
    </>
  );
}

function Fact({ label, value, detail, alarm = false }: { label: string; value: string; detail: string; alarm?: boolean }) {
  return (
    <div className="rounded-xl bg-paper p-4">
      <p className="text-sm text-ink-soft">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${alarm ? "text-alarm" : ""}`}>{value}</p>
      <p className="text-sm text-ink-soft">{detail}</p>
    </div>
  );
}

function TeacherCard({ t, school }: { t: TeacherAssignment; school: string }) {
  return (
    <article className="rounded-xl bg-paper p-5 print:mb-6 print:break-inside-avoid print:rounded-none print:border print:border-rule" data-assignment-teacher={t.name} data-state={t.state ?? undefined}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {t.name}
          {t.role && <span className="ml-2 text-sm font-normal text-ink-soft">{t.role}</span>}
        </h3>
        <p className="tabular-nums">
          <span className="font-semibold">{t.hours}</span> lesuren
          {t.target !== null && (
            <>
              {" "}
              van <span className="font-semibold">{t.target}</span> (<span className={`font-medium ${stateStyle[t.state ?? ""] ?? ""}`}>{loadLabel(t)}</span>)
            </>
          )}
        </p>
      </header>
      <p className="hidden text-sm text-ink-soft print:block">{school}</p>
      {t.lessons.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">Geen lessen.</p>
      ) : (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-1 pr-3 font-medium">Vak</th>
              <th className="py-1 pr-3 font-medium">Klas</th>
              <th className="py-1 pr-3 text-right font-medium">Lesuren</th>
              <th className="py-1 font-medium">Samen met</th>
            </tr>
          </thead>
          <tbody>
            {t.lessons.map((l, i) => (
              <tr key={i} className="border-t border-rule">
                <td className="py-1 pr-3">
                  {l.subject}
                  {l.week && <span className="ml-1 text-ink-soft">(week {l.week})</span>}
                </td>
                <td className="py-1 pr-3">{l.classes}</td>
                <td className="py-1 pr-3 text-right tabular-nums">{l.hours}</td>
                <td className="py-1 text-ink-soft">{l.together}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(t.duties > 0 || t.care > 0) && (
        <p className="mt-3 text-sm">
          {t.duties > 0 && `${t.duties} ${t.duties === 1 ? "toezicht" : "toezichten"} per week`}
          {t.duties > 0 && t.care > 0 && ", "}
          {t.care > 0 && `${t.care} ${t.care === 1 ? "lesuur" : "lesuren"} begeleiding van leerlingen per week`}
        </p>
      )}
    </article>
  );
}
