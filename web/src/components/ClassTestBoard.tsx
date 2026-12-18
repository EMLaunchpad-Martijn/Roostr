"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { addClassTest, removeClassTest, setTestLimits } from "@/app/scholen/test-actions";
import {
  classTestKindLabels,
  freePeriodOn,
  freePeriodText,
  MAX_FREE_PERIOD_NAME,
  MAX_FREE_PERIODS,
  MAX_TEST_TITLE,
  subjectsFor,
  testsOf,
  type ClassTest,
  type ClassTestKind,
  type TestFreePeriod,
  type TestLimits,
} from "@/lib/class-tests";
import { shortDate } from "@/lib/holidays";
import { shiftWeeks, weekRangeText } from "@/lib/my-week";
import type { SchoolData } from "@/lib/school-schema";

type Props = {
  organizationId: string;
  school: Pick<SchoolData, "classes" | "teachers" | "lessons"> & { periods: string[]; days: string[] };
  dates: { date: string; open: boolean }[];
  today: string;
  tests: (ClassTest & { removable: boolean })[];
  limits: TestLimits;
  // Mag het rooster publiceren: elke klas, grenzen kiezen, toch plannen boven de grens.
  planner: boolean;
  // De leerkracht van dit account, of null.
  own: string | null;
  ownClasses: string[];
  wantedClass: string | null;
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
const navLink = "rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist";
const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;
const weekday = (date: string) => new Intl.DateTimeFormat("nl-BE", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

export function ClassTestBoard(props: Props) {
  const { school, dates, tests, limits, planner } = props;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const canPlan = planner || props.ownClasses.length > 0;
  const choosable = planner ? school.classes : school.classes.filter((c) => props.ownClasses.includes(c.id));
  const firstDate = dates.find((d) => d.open && d.date >= props.today)?.date ?? dates.find((d) => d.open)?.date ?? props.today;

  const [shown, setShown] = useState<string>(props.wantedClass ?? "");
  const [classId, setClassId] = useState(props.wantedClass && choosable.some((c) => c.id === props.wantedClass) ? props.wantedClass : (choosable[0]?.id ?? ""));
  const [date, setDate] = useState(firstDate);
  const [period, setPeriod] = useState("");
  const subjects = useMemo(() => (classId ? subjectsFor(school, classId, planner ? null : props.own) : []), [school, classId, planner, props.own]);
  const [subject, setSubject] = useState("");
  const [kind, setKind] = useState<ClassTestKind>("toets");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string; overridable?: boolean } | null>(null);
  const chosenSubject = subjects.includes(subject) ? subject : (subjects[0] ?? "");

  const plan = (force: boolean) =>
    startTransition(async () => {
      const result = await addClassTest(props.organizationId, { classIds: [classId], date, period: period === "" ? null : Number(period), subject: chosenSubject, kind, title }, force);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error, overridable: planner && (result.problems?.length ?? 0) > 0 });
        return;
      }
      setTitle("");
      setMessage({ ok: true, text: `${classTestKindLabels[kind]} gepland.` });
      router.refresh();
    });
  const remove = (id: string) =>
    startTransition(async () => {
      const result = await removeClassTest(props.organizationId, id);
      setMessage(result.ok ? { ok: true, text: "Weggehaald." } : { ok: false, text: result.error });
      if (result.ok) router.refresh();
    });

  const rows = shown ? school.classes.filter((c) => c.id === shown) : school.classes;
  const weekFree = limits.freePeriods.filter((p) => p.start <= dates[dates.length - 1].date && dates[0].date <= p.end);
  const weekLink = (d: string) => `?week=${d}${shown ? `&klas=${shown}` : ""}`;
  const toetsCount = (classId: string, date: string) => testsOf(tests, classId, date).filter((t) => t.kind === "toets").length;

  return (
    <div data-class-tests>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Toetsen</h1>
          <p className="mt-1 text-lg">{weekRangeText(dates.map((d) => d.date))}</p>
        </div>
        <nav className="flex flex-wrap items-center gap-2 text-sm print:hidden" aria-label="Week kiezen">
          <Link href={weekLink(shiftWeeks(dates[0].date, -1))} className={navLink}>
            Vorige week
          </Link>
          <Link href={weekLink(props.today)} className={navLink}>
            Deze week
          </Link>
          <Link href={weekLink(shiftWeeks(dates[0].date, 1))} className={navLink}>
            Volgende week
          </Link>
        </nav>
      </div>
      <p className="mt-3 max-w-prose text-sm text-ink-soft" data-test-limits>
        {limits.perDay === null && limits.perWeek === null
          ? "Er is geen grens op het aantal toetsen per klas."
          : `Een klas krijgt hoogstens ${[limits.perDay !== null ? `${limits.perDay} ${limits.perDay === 1 ? "toets" : "toetsen"} per dag` : "", limits.perWeek !== null ? `${limits.perWeek} per week` : ""].filter(Boolean).join(" en ")}. Taken tellen niet mee.`}
      </p>
      {weekFree.length > 0 && (
        <p className="mt-2 max-w-prose rounded-md bg-warn-bg px-3 py-2 text-sm" data-free-period-note>
          {weekFree.map((p) => `${freePeriodText(p).replace(/^./, (c) => c.toUpperCase())} is het toetsvrij (${p.name}).`).join(" ")} Een taak kan wel.
        </p>
      )}

      {canPlan ? (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="plan-test">
          <h2 id="plan-test" className="text-lg font-semibold">
            Toets of taak plannen
          </h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Klas
              <select value={classId} onChange={(e) => setClassId(e.target.value)} className={field}>
                {choosable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Datum
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Lesuur
              <select value={period} onChange={(e) => setPeriod(e.target.value)} className={field}>
                <option value="">Nog niet gekozen</option>
                {school.periods.map((p, i) => (
                  <option key={i} value={i}>
                    {ord(i + 1)} lesuur ({p})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Vak
              <select value={chosenSubject} onChange={(e) => setSubject(e.target.value)} className={field}>
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Soort
              <select value={kind} onChange={(e) => setKind(e.target.value as ClassTestKind)} className={field}>
                <option value="toets">Toets</option>
                <option value="taak">Taak</option>
              </select>
            </label>
            <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
              Titel (mag leeg)
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MAX_TEST_TITLE} className={field} placeholder="Bv. breuken, hoofdstuk 3" />
            </label>
            <button type="button" onClick={() => plan(false)} disabled={pending || !classId || !chosenSubject} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
              {pending ? "Bezig…" : "Plannen"}
            </button>
          </div>
          {message && (
            <div role={message.ok ? "status" : "alert"} className={`mt-3 flex flex-wrap items-center gap-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
              <span>{message.text}</span>
              {message.overridable && (
                <button type="button" onClick={() => plan(true)} disabled={pending} className="rounded-md px-3 py-1 font-medium shadow-[inset_0_0_0_1px_currentColor]">
                  Toch plannen
                </button>
              )}
            </div>
          )}
        </section>
      ) : (
        <p className="mt-6 max-w-prose rounded-xl bg-paper p-6 text-sm" data-not-linked>
          Je account is niet aan een leerkracht met lessen gekoppeld. Je ziet de toetsen van de klassen, maar plant er zelf geen.
        </p>
      )}

      <section className="mt-6 overflow-x-auto rounded-xl bg-paper p-6" aria-labelledby="week-tests">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="week-tests" className="text-lg font-semibold">
            Deze week per klas
          </h2>
          <label className="flex flex-col gap-1 text-sm print:hidden">
            Klas tonen
            <select value={shown} onChange={(e) => setShown(e.target.value)} className={field}>
              <option value="">Alle klassen</option>
              {school.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <table className="mt-3 w-full min-w-[48rem] table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-20 px-2 py-2 text-left font-medium text-ink-soft">
                Klas
              </th>
              {dates.map((d) => (
                <th key={d.date} scope="col" className="px-2 py-2 text-left font-medium first-letter:uppercase" data-free-day={freePeriodOn(limits, d.date) ? "" : undefined}>
                  {weekday(d.date)} <span className="font-normal text-ink-soft">{shortDate(d.date)}</span>
                  {d.open && freePeriodOn(limits, d.date) && <span className="block text-xs font-normal text-ink-soft">toetsvrij</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="border-t border-rule align-top" data-test-row={c.name}>
                <th scope="row" className="px-2 py-2 text-left font-medium">
                  {c.name}
                </th>
                {dates.map((d) => {
                  const here = testsOf(tests, c.id, d.date);
                  const full = limits.perDay !== null && toetsCount(c.id, d.date) >= limits.perDay;
                  return (
                    <td key={d.date} className={`px-2 py-2 ${!d.open ? "bg-mist/60 text-ink-soft" : full ? "bg-warn-bg" : ""}`} data-full={full || undefined} data-date={d.date}>
                      {!d.open ? (
                        <span className="text-xs">Geen les</span>
                      ) : (
                        <ul className="flex flex-col gap-1.5">
                          {here.map((t) => (
                            <li key={t.id} data-test={t.kind} className="leading-snug">
                              <span className="font-medium">
                                {classTestKindLabels[t.kind]} {t.subject}
                              </span>
                              {t.title && <span>: {t.title}</span>}
                              <span className="block text-xs text-ink-soft">
                                {[t.period !== null ? `${ord(t.period + 1)} lesuur` : "", t.teacherId ? school.teachers.find((x) => x.id === t.teacherId)?.name : ""].filter(Boolean).join(", ")}
                              </span>
                              {t.removable && (
                                <button type="button" onClick={() => remove(t.id)} disabled={pending} className="text-xs text-ink-soft underline underline-offset-2 hover:text-ink print:hidden">
                                  Weghalen
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {planner && <LimitsSetting organizationId={props.organizationId} limits={limits} />}
    </div>
  );
}

function LimitsSetting({ organizationId, limits }: { organizationId: string; limits: TestLimits }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [perDay, setPerDay] = useState(limits.perDay === null ? "" : String(limits.perDay));
  const [perWeek, setPerWeek] = useState(limits.perWeek === null ? "" : String(limits.perWeek));
  const [periods, setPeriods] = useState<TestFreePeriod[]>(limits.freePeriods);
  const change = (i: number, patch: Partial<TestFreePeriod>) => setPeriods((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const save = () =>
    startTransition(async () => {
      const result = await setTestLimits(organizationId, { perDay, perWeek, freePeriods: periods });
      setMessage(result.ok ? { ok: true, text: "Bewaard." } : { ok: false, text: result.error });
      if (result.ok) router.refresh();
    });
  return (
    <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="test-limits">
      <h2 id="test-limits" className="text-lg font-semibold">
        Hoeveel toetsen per klas?
      </h2>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Per dag
          <select value={perDay} onChange={(e) => setPerDay(e.target.value)} className={field}>
            <option value="">Geen grens</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Per week
          <select value={perWeek} onChange={(e) => setPerWeek(e.target.value)} className={field}>
            <option value="">Geen grens</option>
            {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h3 className="mt-5 text-sm font-semibold">Toetsvrije periodes</h3>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">Bijvoorbeeld de week voor de examens. Een leerkracht plant daar geen toetsen; taken kunnen wel.</p>
      {periods.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {periods.map((p, i) => (
            <li key={i} className="flex flex-wrap items-end gap-3" data-free-period>
              <label className="flex flex-col gap-1 text-sm">
                Naam
                <input value={p.name} onChange={(e) => change(i, { name: e.target.value })} maxLength={MAX_FREE_PERIOD_NAME} className={field} placeholder="Bv. week voor de examens" />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Van
                <input type="date" value={p.start} onChange={(e) => change(i, { start: e.target.value })} className={field} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Tot en met
                <input type="date" value={p.end} onChange={(e) => change(i, { end: e.target.value })} className={field} />
              </label>
              <button type="button" onClick={() => setPeriods((list) => list.filter((_, j) => j !== i))} className="py-2 text-sm text-ink-soft underline underline-offset-2 hover:text-ink">
                Periode weghalen
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        {periods.length < MAX_FREE_PERIODS && (
          <button type="button" onClick={() => setPeriods((list) => [...list, { name: "", start: "", end: "" }])} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist">
            Toetsvrije periode toevoegen
          </button>
        )}
        <button type="button" onClick={save} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-60">
          Grenzen bewaren
        </button>
      </div>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
