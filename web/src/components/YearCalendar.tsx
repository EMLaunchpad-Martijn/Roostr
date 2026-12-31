"use client";

import Link from "next/link";
import { useState } from "react";
import { downloadText, fileSlug } from "@/lib/export";
import { longDate, shortDate } from "@/lib/holidays";
import { yearIcs } from "@/lib/ical";
import { monthWeeks, schoolYearLabel, schoolYearMonths, type YearAgendaItem, type YearEvent, type YearEventKind } from "@/lib/year-calendar";

type Props = {
  organizationId: string;
  schoolName: string;
  startYear: number;
  currentYear: number;
  today: string;
  days: number;
  events: YearEvent[];
  agenda: YearAgendaItem[];
  schoolDays: number;
  isTeacher: boolean;
};

const monthNames = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const dayHeads = ["ma", "di", "wo", "do", "vr", "za", "zo"];

// Elke soort zijn eigen kleur, ook in de legende: activiteiten blauwgroen, examens donkerblauw, klassenraden geel, oudercontact groen.
const mark: Record<Exclude<YearEventKind, "vrij">, string> = {
  activiteit: "bg-[#1d7f95]",
  examen: "bg-ink",
  klassenraad: "bg-marker",
  oudercontact: "bg-good",
};
const kindName: Record<YearEventKind, string> = { vrij: "Vrij", activiteit: "Uitstappen en activiteiten", examen: "Examens", klassenraad: "Klassenraden", oudercontact: "Oudercontact" };

export function YearCalendar(props: Props) {
  const { startYear, events, isTeacher } = props;
  const [onlyMine, setOnlyMine] = useState(false);
  const shown = events.filter((e) => e.kind === "vrij" || !onlyMine || e.mine);
  const byDate = new Map<string, YearEvent[]>();
  for (const e of shown) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const agenda = props.agenda.filter((a) => a.kind === "vrij" || !onlyMine || a.mine);
  const base = `/scholen/${props.organizationId}/kalender`;

  const exportIcs = () => {
    const result = yearIcs(`${props.schoolName} ${schoolYearLabel(startYear)}`, agenda, shown);
    if (result.ok) downloadText(`${fileSlug(`${props.schoolName} jaarkalender ${schoolYearLabel(startYear)}`)}.ics`, result.ics, "text/calendar;charset=utf-8");
  };

  return (
    <div data-year-calendar={startYear}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Jaarkalender {schoolYearLabel(startYear)}</h1>
        <nav className="flex gap-4 text-sm print:hidden" aria-label="Schooljaar">
          <Link href={`${base}?jaar=${startYear - 1}`} className="font-medium underline underline-offset-2">
            Vorig schooljaar
          </Link>
          {startYear !== props.currentYear && (
            <Link href={base} className="font-medium underline underline-offset-2">
              Dit schooljaar
            </Link>
          )}
          <Link href={`${base}?jaar=${startYear + 1}`} className="font-medium underline underline-offset-2">
            Volgend schooljaar
          </Link>
        </nav>
      </div>
      <p className="mt-2 max-w-prose text-ink-soft print:hidden">
        Vakanties en vrije dagen, uitstappen en activiteiten, klassenraden, het oudercontact en de examens van het hele schooljaar.
        Wat hier staat, komt uit de dagindeling, de activiteiten onderaan en de planningen van klassenraden, oudercontact en examens.
        {isTeacher && " Wat jou aangaat, heeft een rand."} Hoeveel lessen er nog zijn tot de examens of het einde van het schooljaar, zie je bij{" "}
        <Link href={`/scholen/${props.organizationId}/lessen`} className="font-medium underline underline-offset-2">
          Lessen tellen
        </Link>
        .
      </p>
      <p className="mt-2 text-sm" data-school-days={props.schoolDays}>
        {props.schoolDays} lesdagen voor de hele school, van 1 september tot 30 juni.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm print:hidden">
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="Legende">
          <li className="flex items-center gap-1.5">
            <span className="closed-slot bg-mist inline-block size-3.5 rounded-sm border border-rule" aria-hidden /> Vrij voor de hele school
          </li>
          <li className="flex items-center gap-1.5">
            <span className="inline-block size-3.5 rounded-sm border-2 border-dashed border-ink-soft" aria-hidden /> Vrij voor enkele klassen of een halve dag
          </li>
          {(["activiteit", "examen", "klassenraad", "oudercontact"] as const).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span className={`inline-block h-1.5 w-4 rounded-full ${mark[k]}`} aria-hidden /> {kindName[k]}
            </li>
          ))}
        </ul>
        {isTeacher && (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} className="accent-ink" />
            Alleen wat mij aangaat
          </label>
        )}
        <div className="ml-auto flex gap-4">
          <button type="button" onClick={exportIcs} className="font-medium underline underline-offset-2">
            Zet in je agenda
          </button>
          <button type="button" onClick={() => window.print()} className="font-medium underline underline-offset-2">
            Afdrukken
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 print:grid-cols-5 print:gap-2">
        {schoolYearMonths(startYear).map(({ year, month }) => (
          <section key={`${year}-${month}`} className="rounded-xl bg-paper p-3 print:break-inside-avoid print:p-1" aria-label={`${monthNames[month]} ${year}`}>
            <h2 className="font-semibold capitalize">
              {monthNames[month]} {year}
            </h2>
            <table className="mt-2 w-full table-fixed border-collapse text-center text-xs">
              <thead>
                <tr className="text-ink-soft">
                  {dayHeads.slice(0, props.days).map((d) => (
                    <th key={d} className="pb-1 font-medium">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthWeeks(year, month, props.days).map((week, w) => (
                  <tr key={w}>
                    {week.map((date, i) => (
                      <td key={i} className="p-0.5">
                        {date && <DayCell date={date} events={byDate.get(date) ?? []} today={date === props.today} />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>

      <section className="mt-8" aria-labelledby="year-agenda">
        <h2 id="year-agenda" className="text-lg font-semibold">
          Het hele jaar op een rij
        </h2>
        {agenda.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft">
            Er staat nog niets in dit schooljaar. Voeg vakanties toe bij Gegevens, Dagindeling, of plan klassenraden, oudercontact of examens.
          </p>
        ) : (
          <table className="mt-2 w-full border-collapse text-sm" data-year-agenda={agenda.length}>
            <tbody>
              {agenda.map((a) => (
                <tr key={a.key} className="border-b border-rule/60 align-top" data-agenda-kind={a.kind} data-mine={a.mine || undefined}>
                  <td className="whitespace-nowrap py-1.5 pr-4">{a.from === a.until ? longDate(a.from) : `${shortDate(a.from, true)} tot ${shortDate(a.until, true)}`}</td>
                  <td className="py-1.5 pr-4">
                    <span className="flex items-center gap-2 font-medium">
                      {a.kind !== "vrij" && <span className={`inline-block h-1.5 w-4 shrink-0 rounded-full ${mark[a.kind]}`} aria-hidden />}
                      {a.title}
                    </span>
                  </td>
                  <td className={`py-1.5 ${a.mine ? "" : "text-ink-soft"}`}>{a.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function DayCell({ date, events, today }: { date: string; events: YearEvent[]; today: boolean }) {
  const free = events.filter((e) => e.kind === "vrij");
  const wholeDay = free.some((e) => e.wholeDay);
  const others = events.filter((e) => e.kind !== "vrij");
  const mine = others.some((e) => e.mine);
  const label = [longDate(date), ...events.map((e) => `${e.title}: ${e.detail}`)].join(". ");
  return (
    <div
      title={label}
      aria-label={label}
      data-day={date}
      data-free={wholeDay ? "heel" : free.length > 0 ? "deels" : undefined}
      data-kinds={others.map((e) => e.kind).join(" ") || undefined}
      data-mine={mine || undefined}
      className={[
        "flex h-9 flex-col items-center justify-start rounded-md pt-0.5",
        wholeDay ? "closed-slot bg-mist text-ink-soft" : "",
        !wholeDay && free.length > 0 ? "border-2 border-dashed border-ink-soft/60" : "",
        mine ? "ring-2 ring-ink" : "",
        today ? "font-bold underline decoration-2 underline-offset-2" : "",
      ].join(" ")}
    >
      <span>{Number(date.slice(8))}</span>
      {others.length > 0 && (
        <span className="mt-0.5 flex gap-0.5" aria-hidden>
          {others.map((e) => (
            <span key={e.key} className={`h-1 w-2.5 rounded-full ${mark[e.kind as Exclude<YearEventKind, "vrij">]}`} />
          ))}
        </span>
      )}
    </div>
  );
}
