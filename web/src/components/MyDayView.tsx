"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { longDate } from "@/lib/holidays";
import { daySummary, type DayEntry, type DayEntryKind, type MyDay } from "@/lib/my-day";

type Props = {
  date: string;
  today: string;
  prev: string;
  next: string;
  published: boolean;
  // De leerkracht wiens dag getoond wordt, of null als er niemand gekozen of gekoppeld is.
  teacher: { id: string; name: string } | null;
  // Is dat de leerkracht die bij dit account hoort?
  own: boolean;
  linked: boolean;
  // Voor wie het rooster mag publiceren: de leerkrachten om uit te kiezen.
  choices: { id: string; name: string }[] | null;
  day: MyDay | null;
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
const navLink = "rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist";

const kindLabels: Record<DayEntryKind, string> = {
  les: "Les",
  overname: "Overname",
  toezicht: "Toezicht",
  begeleiding: "Begeleiding",
  reservatie: "Reservatie",
};

export function MyDayView(props: Props) {
  const { date, today, teacher, day } = props;
  const router = useRouter();
  const go = (changes: Record<string, string>) => {
    const query = new URLSearchParams({ datum: date, ...(teacher && !props.own ? { leerkracht: teacher.id } : {}), ...changes });
    if (!query.get("leerkracht")) query.delete("leerkracht");
    return `?${query.toString()}`;
  };

  return (
    <div data-my-day data-date={date}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{!teacher || props.own ? "Mijn dag" : `De dag van ${teacher.name}`}</h1>
          <p className="mt-1 text-lg first-letter:uppercase">
            {longDate(date)}
            {date === today && <span className="ml-2 text-base text-ink-soft">(vandaag)</span>}
          </p>
        </div>
        <nav className="flex flex-wrap items-center gap-2 text-sm print:hidden" aria-label="Dag kiezen">
          <Link href={go({ datum: props.prev })} className={navLink}>
            Vorige lesdag
          </Link>
          {date !== today && (
            <Link href={go({ datum: today })} className={navLink}>
              Vandaag
            </Link>
          )}
          <Link href={go({ datum: props.next })} className={navLink}>
            Volgende lesdag
          </Link>
          <input type="date" value={date} onChange={(e) => e.target.value && router.push(go({ datum: e.target.value }))} className={field} aria-label="Datum" />
        </nav>
      </div>

      {props.choices && (
        <label className="mt-4 flex flex-wrap items-center gap-2 text-sm print:hidden">
          De dag bekijken van
          <select
            value={teacher?.id ?? ""}
            onChange={(e) => router.push(go({ leerkracht: e.target.value }))}
            className={field}
            aria-label="Leerkracht"
          >
            {!teacher && <option value="">Kies een leerkracht</option>}
            {props.choices.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {!teacher ? (
        <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-not-linked>
          {props.choices
            ? "Kies een leerkracht om de dag te zien. Is je account aan een leerkracht gekoppeld (op de pagina Team), dan zie je hier meteen je eigen dag."
            : "Je account is nog niet aan een leerkracht uit het rooster gekoppeld. Vraag aan de roostermaker om dat op de pagina Team te doen; daarna zie je hier je lessen, toezichten en vervangingen van de dag."}
        </p>
      ) : !props.published ? (
        <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-no-published>
          Er is nog geen gepubliceerd rooster. Zodra het rooster gepubliceerd is, zie je hier wat er op een dag te doen is.
        </p>
      ) : day ? (
        <DayList day={day} own={props.own} name={teacher.name} />
      ) : null}
    </div>
  );
}

function DayList({ day, own, name }: { day: MyDay; own: boolean; name: string }) {
  if (day.closed) return <p className="mt-6 rounded-xl bg-paper p-6">{day.closed}</p>;
  return (
    <section className="mt-6 rounded-xl bg-paper p-6" aria-labelledby="day-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="day-title" className="text-lg font-semibold" data-day-summary>
          {daySummary(day)}
        </h2>
        <button type="button" onClick={() => window.print()} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] print:hidden">
          Afdrukken
        </button>
      </div>
      {day.absence && (
        <p className="mt-3 rounded-lg bg-warn-bg px-4 py-2 text-sm" data-absent>
          {own ? "Je bent" : `${name} is`} afwezig gemeld
          {day.absence.part ? ` in de ${day.absence.part}` : " voor de hele dag"}
          {day.absence.note ? ` (${day.absence.note})` : ""}.
        </p>
      )}
      {day.entries.length === 0 ? (
        <p className="mt-3 text-ink-soft">{own ? "Je hebt" : `${name} heeft`} vandaag geen lessen, toezichten of andere taken in Roostr.</p>
      ) : (
        <ol className="mt-4 flex flex-col">
          {day.entries.map((e) => (
            <Entry key={e.key} entry={e} />
          ))}
        </ol>
      )}
    </section>
  );
}

function Entry({ entry: e }: { entry: DayEntry }) {
  const off = e.status === "vervalt";
  const extra = e.status === "erbij";
  return (
    <li
      className={`grid grid-cols-[9rem_1fr] gap-x-4 border-t border-rule py-3 first:border-t-0 max-sm:grid-cols-1 ${extra ? "-mx-3 rounded-lg border-t-0 bg-good-bg px-3" : ""}`}
      data-entry={e.kind}
      data-status={e.status}
    >
      <span className={`text-sm tabular-nums ${e.kind === "toezicht" ? "italic" : ""} text-ink-soft`}>{e.when}</span>
      <div>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className={`font-medium ${off ? "text-ink-soft line-through" : ""}`}>{e.title}</span>
          {e.place && <span className="text-sm text-ink-soft">{e.place}</span>}
          {e.kind !== "les" && <span className="text-xs text-ink-soft">{kindLabels[e.kind]}</span>}
        </p>
        {(e.note || off || extra) && (
          <p className={`text-sm ${off ? "text-alarm" : extra ? "text-good" : "text-ink-soft"}`}>
            {off && !e.note.startsWith("Je bent") && !e.note.startsWith("De klas") ? "Valt weg. " : ""}
            {extra && e.kind !== "overname" && !e.note ? "Erbij vandaag." : ""}
            {e.note}
          </p>
        )}
      </div>
    </li>
  );
}
