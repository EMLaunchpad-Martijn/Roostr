"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reportOwnAbsence, saveOwnTasks, withdrawOwnAbsence } from "@/app/scholen/substitution-actions";
import { longDate } from "@/lib/holidays";
import { daySummary, type ClassPupilToday, type DayEntry, type DayEntryKind, type MyDay } from "@/lib/my-day";
import type { SwapView } from "@/lib/lesson-swaps";
import { SwapPanel, type SwapChoice } from "./SwapPanel";

type Props = {
  organizationId: string;
  // Mag deze leerkracht zich op deze dag zelf afwezig melden (eigen dag, vandaag of later, lesdag)?
  canReport: boolean;
  // Kan de leerkracht de eigen, zelf gemelde afwezigheid nog intrekken?
  withdrawable: boolean;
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
  // Afwezig: de eigen lessen van die dag, om een opdracht voor de vervanger bij te zetten.
  taskLessons: { lessonId: string; period: number; label: string; task: string }[];
  // Lesuren ruilen (alleen op de eigen dag): wat kan, en de vragen vanaf vandaag.
  swapChoices: SwapChoice[];
  swaps: SwapView[];
  // Voor een klastitularis: de leerlingen van de eigen klas die vandaag (een tijd) niet in de klas zijn.
  myClass?: { classIds: string[]; names: string; pupils: ClassPupilToday[] } | null;
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
const navLink = "rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist";

const kindLabels: Record<DayEntryKind, string> = {
  les: "Les",
  overname: "Overname",
  toezicht: "Toezicht",
  begeleiding: "Begeleiding",
  overleg: "Overleg",
  permanentie: "Permanentie",
  reservatie: "Reservatie",
  klassenraad: "Klassenraad",
  oudercontact: "Oudercontact",
  examen: "Examen",
  activiteit: "Activiteit",
  toets: "Toets",
  stagebezoek: "Stagebezoek",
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
          <Link href={`/scholen/${props.organizationId}/mijn-dag/week${go({})}`} className={navLink}>
            Hele week
          </Link>
          <Link href={`/scholen/${props.organizationId}/toetsen`} className={navLink}>
            Toetsen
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
        <>
          {props.canReport && <OwnAbsence organizationId={props.organizationId} date={date} absence={day.absence} withdrawable={props.withdrawable} />}
          {props.taskLessons.length > 0 && <OwnTasks organizationId={props.organizationId} date={date} lessons={props.taskLessons} />}
          {props.own && <SwapPanel organizationId={props.organizationId} date={date} choices={props.swapChoices} swaps={props.swaps} />}
          <DayList day={day} own={props.own} name={teacher.name} />
          {props.myClass && !day.closed && <ClassToday myClass={props.myClass} own={props.own} />}
        </>
      ) : null}
    </div>
  );
}

/** De klas van de klastitularis: wie er vandaag niet in de klas is (begeleiding, stage, niet op school). */
function ClassToday({ myClass, own }: { myClass: NonNullable<Props["myClass"]>; own: boolean }) {
  return (
    <section className="mt-6 rounded-xl bg-paper p-6" aria-labelledby="class-today" data-class-today={myClass.pupils.length}>
      <h2 id="class-today" className="text-lg font-semibold">
        {own ? (myClass.classIds.length > 1 ? "Jouw klassen" : "Jouw klas") : "Klas"} {myClass.names} vandaag
      </h2>
      {myClass.pupils.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">Volgens Begeleiding en Stages is iedereen de hele dag in de klas.</p>
      ) : (
        <ul className="mt-2 flex flex-col divide-y divide-rule text-sm">
          {myClass.pupils.map((p) => (
            <li key={`${p.label}-${p.classIds.join()}`} className="py-2" data-class-pupil={p.label}>
              <span className="font-medium">{p.label}</span>
              {(myClass.classIds.length > 1 || p.classIds.length > 1) && <span className="text-ink-soft"> ({p.classes})</span>}
              <ul className="text-ink-soft">
                {p.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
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

/** Zichzelf afwezig melden voor deze dag, of een zelf gemelde afwezigheid intrekken. */
function OwnAbsence({ organizationId, date, absence, withdrawable }: { organizationId: string; date: string; absence: MyDay["absence"]; withdrawable: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const report = () =>
    startTransition(async () => {
      const result = await reportOwnAbsence(organizationId, date, { part: part || null, note });
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setOpen(false);
      setMessage({ ok: true, text: result.mailed ? "Je afwezigheid is gemeld. De roostermaker kreeg een mail." : "Je afwezigheid is gemeld. De roostermaker ziet ze bij de vervangingen." });
      router.refresh();
    });
  const withdraw = () =>
    startTransition(async () => {
      const result = await withdrawOwnAbsence(organizationId, date);
      setMessage(result.ok ? { ok: true, text: "Je afwezigheid is ingetrokken." } : { ok: false, text: result.error });
      if (result.ok) router.refresh();
    });

  return (
    <div className="mt-4 print:hidden" data-own-absence>
      {!absence && !open && (
        <button type="button" onClick={() => setOpen(true)} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
          Afwezig melden
        </button>
      )}
      {absence?.self && !withdrawable && (
        <p className="text-sm text-ink-soft" data-arranged>
          De roostermaker regelde je lessen al. Klopt je afwezigheid niet meer? Vraag het aan de roostermaker.
        </p>
      )}
      {absence?.self && withdrawable && (
        <button type="button" onClick={withdraw} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-60">
          Afwezigheid intrekken
        </button>
      )}
      {!absence && open && (
        <div className="flex flex-col gap-3 rounded-xl bg-paper p-6" data-own-absence-form>
          <p className="max-w-prose text-sm text-ink-soft">
            De roostermaker ziet je afwezigheid meteen bij de vervangingen. Een reden zoals een ziekte hoeft niet: vul alleen in wat
            nuttig is voor wie je lessen overneemt.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Wanneer
              <select value={part} onChange={(e) => setPart(e.target.value)} className={field} aria-label="Wanneer afwezig">
                <option value="">De hele dag</option>
                <option value="voormiddag">Voormiddag</option>
                <option value="namiddag">Namiddag</option>
              </select>
            </label>
            <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm">
              Opmerking voor de vervanger (mag leeg)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} className={field} aria-label="Opmerking voor de vervanger" placeholder="Bv. taken liggen in de map op mijn bureau" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={report} disabled={pending} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
              {pending ? "Bezig…" : "Afwezigheid melden"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-4 py-2 text-sm font-medium">
              Annuleren
            </button>
          </div>
        </div>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

/** Afwezig: per eigen les een opdracht voor wie overneemt. Die ziet ze bij Mijn dag en in de mail. */
function OwnTasks({ organizationId, date, lessons }: { organizationId: string; date: string; lessons: Props["taskLessons"] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(lessons.map((l) => [`${l.lessonId}@${l.period}`, l.task])));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const save = () =>
    startTransition(async () => {
      const tasks = lessons.map((l) => ({ lessonId: l.lessonId, period: l.period, text: texts[`${l.lessonId}@${l.period}`] ?? "" }));
      const result = await saveOwnTasks(organizationId, date, tasks);
      setMessage(result.ok ? { ok: true, text: "Je opdrachten zijn bewaard. Wie je lessen overneemt, ziet ze bij Mijn dag." } : { ok: false, text: result.error });
      if (result.ok) router.refresh();
    });
  return (
    <section className="mt-4 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="own-tasks" data-own-tasks={lessons.length}>
      <h2 id="own-tasks" className="font-semibold">
        Opdrachten voor wie je lessen overneemt
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">Wat moeten de leerlingen doen? Laat leeg als er niets is.</p>
      <ul className="mt-3 flex flex-col gap-3">
        {lessons.map((l) => {
          const key = `${l.lessonId}@${l.period}`;
          return (
            <li key={key}>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{l.label}</span>
                <textarea
                  aria-label={`Opdracht bij ${l.label}`}
                  value={texts[key] ?? ""}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => setTexts({ ...texts, [key]: e.target.value })}
                  className={field}
                  placeholder="Bv. werkbundel blz. 12 tot 14, oplossingen in de klasmap"
                />
              </label>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={save} disabled={pending} className="mt-3 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
        {pending ? "Bezig…" : "Opdrachten bewaren"}
      </button>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
