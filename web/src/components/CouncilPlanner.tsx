"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveCouncilPlan } from "@/app/scholen/council-actions";
import {
  clock,
  councilCapacity,
  councilClasses,
  councilIssues,
  councilMembers,
  councilTotals,
  MAX_PARALLEL,
  MAX_SESSIONS,
  planCouncils,
  sessionLabel,
  slotCount,
  slotTime,
  sortedSessions,
  teacherCouncils,
  type CouncilPlan,
  type CouncilSession,
} from "@/lib/councils";
import { councilSheets } from "@/lib/daily-sheets";
import { downloadBlob, downloadText, fetchLogo, fileSlug } from "@/lib/export";
import { councilIcs } from "@/lib/ical";
import { longDate, shortDate } from "@/lib/holidays";
import type { SchoolData } from "@/lib/school-schema";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  initial: CouncilPlan;
  canEdit: boolean;
  myTeacherId: string | null;
};

const field = "rounded-md border border-rule bg-paper px-2 py-1 text-sm";
const durations = [15, 20, 25, 30, 40, 45, 50, 60, 90];
const newId = () => `m${Math.random().toString(36).slice(2, 10)}`;
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function CouncilPlanner(props: Props) {
  const { organizationId, school, canEdit } = props;
  const router = useRouter();
  const [plan, setPlan] = useState<CouncilPlan>(props.initial);
  const [saved, setSaved] = useState(() => JSON.stringify(props.initial));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const teacherName = useMemo(() => new Map(school.teachers.map((t) => [t.id, t.name])), [school.teachers]);
  const className = useMemo(() => new Map(school.classes.map((c) => [c.id, c.name])), [school.classes]);
  const sessions = sortedSessions(plan);
  const classes = councilClasses(school, plan);
  const issues = useMemo(() => councilIssues(school, plan), [school, plan]);
  const capacity = councilCapacity(school, plan);
  const totals = councilTotals(school, plan);
  const dirty = JSON.stringify(plan) !== saved;
  const withLessons = new Set(school.lessons.flatMap((l) => l.class_ids));
  const troubled = new Set(issues.filter((i) => !i.text.startsWith("Nog geen plaats")).flatMap((i) => i.classIds));

  const update = (next: CouncilPlan) => {
    setPlan(next);
    setMessage(null);
  };
  const changeSession = (id: string, change: Partial<CouncilSession>) =>
    update({ ...plan, sessions: plan.sessions.map((s) => (s.id === id ? { ...s, ...change } : s)) });
  const addSession = () => {
    const last = sessions.at(-1);
    const next = last ? new Date(`${last.date}T12:00:00`) : new Date();
    next.setDate(next.getDate() + 1);
    while (next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1);
    update({ ...plan, sessions: [...plan.sessions, { id: newId(), date: isoOf(next), start: last?.start ?? "13:00", end: last?.end ?? "17:00" }] });
  };
  const removeSession = (id: string) =>
    update({ ...plan, sessions: plan.sessions.filter((s) => s.id !== id), slots: plan.slots.filter((s) => s.sessionId !== id) });
  const toggleClass = (id: string, on: boolean) => {
    const current = plan.classIds ?? school.classes.filter((c) => withLessons.has(c.id)).map((c) => c.id);
    const next = on ? [...new Set([...current, id])] : current.filter((c) => c !== id);
    const all = school.classes.filter((c) => withLessons.has(c.id)).map((c) => c.id);
    const same = next.length === all.length && all.every((c) => next.includes(c));
    update({ ...plan, classIds: same ? null : next, slots: on ? plan.slots : plan.slots.filter((s) => s.classId !== id) });
  };
  const moveClass = (classId: string, value: string) => {
    const rest = plan.slots.filter((s) => s.classId !== classId);
    if (!value) return update({ ...plan, slots: rest });
    const [sessionId, index] = value.split("#");
    update({ ...plan, slots: [...rest, { classId, sessionId, index: Number(index) }] });
  };
  const distribute = () => {
    const result = planCouncils(school, plan);
    update({ ...plan, slots: result.slots });
    const left = result.unplaced.map((id) => className.get(id)).join(", ");
    setMessage(
      result.unplaced.length === 0
        ? { ok: true, text: `Alle ${result.slots.length} klassenraden hebben een plaats. Kijk ze na en bewaar.` }
        : { ok: false, text: `Niet alles past: geen plaats voor ${left}. Voeg een moment toe, maak de momenten langer of laat meer klassenraden tegelijk doorgaan.` },
    );
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveCouncilPlan(organizationId, plan);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setSaved(JSON.stringify(plan));
      setMessage({ ok: true, text: "De klassenraden zijn bewaard." });
      router.refresh();
    });

  const exportExcel = async () => {
    const logo = await fetchLogo();
    const bytes = writeWorkbook(councilSheets(school, plan, { title: `${plan.name} ${school.name}`, logo: logo && sheetLogo(logo) }));
    downloadBlob(`${fileSlug(school.name)}-klassenraden.xlsx`, new Blob([bytes], { type: xlsxMime }));
  };

  const places = sessions.flatMap((s) =>
    Array.from({ length: slotCount(s, plan.minutes) }, (_, index) => ({ session: s, index, value: `${s.id}#${index}` })),
  );
  const at = (sessionId: string, index: number) => plan.slots.filter((s) => s.sessionId === sessionId && s.index === index).map((s) => s.classId);
  const mine = props.myTeacherId ? teacherCouncils(school, plan, props.myTeacherId) : [];
  const names = (ids: string[]) => ids.map((id) => teacherName.get(id) ?? "?").join(", ");

  return (
    <div data-councils>
      <h1 className="text-3xl font-semibold tracking-tight">{plan.name || "Klassenraden"}</h1>
      <p className="mt-2 max-w-prose text-ink-soft print:hidden">
        Bij een klassenraad zijn alle leerkrachten en begeleiders van de klas samen. Kies de momenten en hoe lang één
        klassenraad duurt. Roostr verdeelt de klassen zodat niemand op twee plaatsen tegelijk moet zijn, zo weinig
        mogelijk mensen moeten wachten tussen hun klassenraden en zo weinig mogelijk mensen een extra keer moeten komen.
      </p>

      {props.myTeacherId && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="my-councils" data-my-councils={mine.length}>
          <h2 id="my-councils" className="text-lg font-semibold">
            Jouw klassenraden
          </h2>
          {mine.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Je hebt geen klassenraden in dit plan.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {mine.map((day) => (
                <li key={day.session.id}>
                  <span className="font-medium">{longDate(day.session.date)}</span>:{" "}
                  {day.councils.map((c) => `${className.get(c.classId)} om ${clock(c.start)}`).join(", ")}
                  {day.waiting > 0 && <span className="text-ink-soft"> (tussendoor {day.waiting} keer wachten)</span>}
                </li>
              ))}
            </ul>
          )}
          {mine.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const result = councilIcs(school, plan, props.myTeacherId!);
                if (result.ok) downloadText(`${fileSlug(`klassenraden ${teacherName.get(props.myTeacherId!) ?? ""}`)}.ics`, result.ics, "text/calendar;charset=utf-8");
              }}
              className="mt-3 text-sm font-medium underline underline-offset-2"
            >
              Zet in je agenda
            </button>
          )}
        </section>
      )}

      {canEdit && (
        <section className="mt-6 flex flex-col gap-5 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="council-setup" data-council-setup>
          <h2 id="council-setup" className="text-lg font-semibold">
            Momenten en klassen
          </h2>
          <div className="flex flex-wrap items-end gap-4 text-sm">
            <label className="flex flex-col gap-1">
              <span className="font-medium">Naam</span>
              <input aria-label="Naam van de klassenraden" value={plan.name} maxLength={80} onChange={(e) => update({ ...plan, name: e.target.value })} className={`${field} w-64`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">Eén klassenraad duurt</span>
              <select aria-label="Duur van een klassenraad" value={plan.minutes} onChange={(e) => update({ ...plan, minutes: Number(e.target.value) })} className={field}>
                {[...new Set([...durations, plan.minutes])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m} minuten
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">Tegelijk</span>
              <select aria-label="Klassenraden tegelijk" value={plan.parallel} onChange={(e) => update({ ...plan, parallel: Number(e.target.value) })} className={field}>
                {Array.from({ length: MAX_PARALLEL }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "één tegelijk" : `${n} tegelijk`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-col gap-2 text-sm">
            <h3 className="font-semibold">Momenten</h3>
            {sessions.length === 0 && <p className="text-ink-soft">Nog geen momenten. Voeg bijvoorbeeld drie namiddagen toe.</p>}
            <ul className="flex flex-col gap-2">
              {/* In de volgorde van toevoegen: een rij springt niet weg terwijl je de datum wijzigt. */}
              {plan.sessions.map((s, i) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3" data-council-session>
                  <input type="date" aria-label={`Datum van moment ${i + 1}`} value={s.date} onChange={(e) => e.target.value && changeSession(s.id, { date: e.target.value })} className={field} />
                  <label className="flex items-center gap-2">
                    <span className="text-ink-soft">van</span>
                    <input type="time" aria-label={`Begin van moment ${i + 1}`} value={s.start} onChange={(e) => e.target.value && changeSession(s.id, { start: e.target.value })} className={field} />
                  </label>
                  <label className="flex items-center gap-2">
                    <span className="text-ink-soft">tot</span>
                    <input type="time" aria-label={`Einde van moment ${i + 1}`} value={s.end} onChange={(e) => e.target.value && changeSession(s.id, { end: e.target.value })} className={field} />
                  </label>
                  <span className="text-ink-soft">{slotCount(s, plan.minutes)} na elkaar</span>
                  <button type="button" onClick={() => removeSession(s.id)} aria-label={`Moment ${i + 1} verwijderen`} className="font-medium text-alarm underline underline-offset-2">
                    Verwijderen
                  </button>
                </li>
              ))}
            </ul>
            {plan.sessions.length < MAX_SESSIONS && (
              <button type="button" onClick={addSession} className="self-start font-medium underline underline-offset-2">
                Moment toevoegen
              </button>
            )}
          </div>

          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="font-semibold">Klassen</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {school.classes
                .filter((c) => withLessons.has(c.id) || plan.classIds?.includes(c.id))
                .map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={classes.some((x) => x.id === c.id)} onChange={(e) => toggleClass(c.id, e.target.checked)} className="accent-ink" />
                    {c.name}
                  </label>
                ))}
            </div>
          </fieldset>

          <p className="text-sm" data-council-capacity>
            {capacity.needed === 1 ? "1 klassenraad" : `${capacity.needed} klassenraden`} en {capacity.places === 1 ? "1 plaats" : `${capacity.places} plaatsen`}.
            {capacity.places < capacity.needed && " Er zijn te weinig plaatsen: voeg een moment toe of laat meer klassenraden tegelijk doorgaan."}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={distribute}
              disabled={sessions.length === 0 || classes.length === 0}
              className="rounded-md border border-ink px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              Klassenraden verdelen
            </button>
            <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:opacity-50">
              {pending ? "Bezig…" : "Klassenraden bewaren"}
            </button>
            {dirty && <span className="text-sm text-ink-soft">Niet bewaard</span>}
          </div>
        </section>
      )}

      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-4 rounded-md px-3 py-2 text-sm print:hidden ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}

      {issues.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1 rounded-xl border border-alarm/40 p-4 text-sm text-alarm" data-council-issues>
          {issues.map((i) => (
            <li key={i.text}>{i.text}</li>
          ))}
        </ul>
      )}

      {plan.slots.length > 0 && (
        <section className="mt-6" aria-labelledby="council-overview" data-council-overview>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="council-overview" className="text-lg font-semibold">
              Overzicht
            </h2>
            <div className="flex gap-4 text-sm print:hidden">
              <button type="button" onClick={exportExcel} className="font-medium underline underline-offset-2">
                Naar Excel
              </button>
              <button type="button" onClick={() => window.print()} className="font-medium underline underline-offset-2">
                Afdrukken
              </button>
            </div>
          </div>
          <p className="mt-1 text-sm text-ink-soft" data-council-totals>
            Samen {totals.visits === 1 ? "komt 1 keer iemand" : `komen de leerkrachten ${totals.visits} keer`} en{" "}
            {totals.waiting === 0 ? "niemand moet wachten tussen twee klassenraden." : `wachten ze samen ${totals.waiting} keer een klassenraad lang.`}
          </p>
          {sessions.map((s) => (
            <div key={s.id} className="mt-4 break-inside-avoid">
              <h3 className="text-sm font-semibold">{sessionLabel(s)}</h3>
              <table className="mt-2 w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-rule text-left">
                    <th className="w-28 py-1 pr-3 font-medium">Uur</th>
                    <th className="w-20 py-1 pr-3 font-medium">Klas</th>
                    <th className="py-1 font-medium">Wie</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: slotCount(s, plan.minutes) }, (_, index) => {
                    const ids = at(s.id, index);
                    const t = slotTime(s, plan.minutes, index);
                    const time = `${clock(t.start)} tot ${clock(t.end)}`;
                    if (ids.length === 0) {
                      return (
                        <tr key={index} className="border-b border-rule/60 text-ink-soft">
                          <td className="py-1 pr-3 tabular-nums">{time}</td>
                          <td className="py-1 pr-3" colSpan={2}>
                            vrij
                          </td>
                        </tr>
                      );
                    }
                    return ids.map((classId, n) => (
                      <tr key={`${index}-${classId}`} className="border-b border-rule/60 align-top" data-council={className.get(classId)} data-trouble={troubled.has(classId) || undefined}>
                        <td className="py-1 pr-3 tabular-nums">{n === 0 ? time : ""}</td>
                        <td className={`py-1 pr-3 font-medium ${troubled.has(classId) ? "text-alarm" : ""}`}>{className.get(classId)}</td>
                        <td className="py-1">{names(councilMembers(school, classId)) || <span className="text-ink-soft">geen leerkrachten</span>}</td>
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      )}

      {canEdit && plan.slots.length > 0 && (
        <details className="mt-6 rounded-xl bg-paper p-6 print:hidden">
          <summary className="cursor-pointer text-sm font-semibold">Een klassenraad verplaatsen</summary>
          <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {classes.map((c) => {
              const slot = plan.slots.find((s) => s.classId === c.id);
              return (
                <li key={c.id} className="flex items-center gap-2">
                  <span className="w-12 font-medium">{c.name}</span>
                  <select aria-label={`Plaats van ${c.name}`} value={slot ? `${slot.sessionId}#${slot.index}` : ""} onChange={(e) => moveClass(c.id, e.target.value)} className={field}>
                    <option value="">nog geen plaats</option>
                    {places.map((p) => (
                      <option key={p.value} value={p.value}>
                        {shortDate(p.session.date)} om {clock(slotTime(p.session, plan.minutes, p.index).start)}
                      </option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {plan.slots.length > 0 && (
        <details className="mt-4 rounded-xl bg-paper p-6 print:hidden" data-council-teachers>
          <summary className="cursor-pointer text-sm font-semibold">Per leerkracht</summary>
          <table className="mt-3 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-rule text-left">
                <th className="py-1 pr-3 font-medium">Leerkracht</th>
                <th className="py-1 pr-3 font-medium">Wanneer</th>
                <th className="py-1 font-medium">Wachten</th>
              </tr>
            </thead>
            <tbody>
              {[...school.teachers]
                .sort((a, b) => a.name.localeCompare(b.name, "nl"))
                .map((t) => ({ t, days: teacherCouncils(school, plan, t.id) }))
                .filter((x) => x.days.length > 0)
                .map(({ t, days }) => (
                  <tr key={t.id} className="border-b border-rule/60 align-top" data-council-teacher={t.name}>
                    <td className="py-1 pr-3 font-medium">{t.name}</td>
                    <td className="py-1 pr-3">
                      {days.map((d) => `${shortDate(d.session.date)} ${clock(d.councils[0].start)} tot ${clock(d.councils.at(-1)!.end)} (${d.councils.map((c) => className.get(c.classId)).join(", ")})`).join("; ")}
                    </td>
                    <td className="py-1 tabular-nums">{days.reduce((n, d) => n + d.waiting, 0)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
