"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveParentEvening } from "@/app/scholen/parent-evening-actions";
import { clock } from "@/lib/councils";
import { parentEveningSheets } from "@/lib/daily-sheets";
import { downloadBlob, downloadText, fetchLogo, fileSlug } from "@/lib/export";
import { parentEveningIcs } from "@/lib/ical";
import {
  eveningIssues,
  eveningLabel,
  eveningSlots,
  eveningTotals,
  familySchedule,
  MAX_FAMILIES,
  MAX_LABEL,
  parseFamilies,
  planEvening,
  teacherSchedule,
  teachersOfClass,
  type Family,
  type ParentEvening,
  type Preference,
} from "@/lib/parent-evening";
import type { SchoolData } from "@/lib/school-schema";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  initial: ParentEvening;
  canEdit: boolean;
  myTeacherId: string | null;
};

const field = "rounded-md border border-rule bg-paper px-2 py-1 text-sm";
const durations = [5, 10, 15, 20, 30];
const newId = () => `g${Math.random().toString(36).slice(2, 10)}`;

export function ParentEveningPlanner(props: Props) {
  const { organizationId, school, canEdit } = props;
  const router = useRouter();
  const [plan, setPlan] = useState<ParentEvening>(props.initial);
  const [saved, setSaved] = useState(() => JSON.stringify(props.initial));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pasted, setPasted] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [view, setView] = useState<"leerkracht" | "gezin">("leerkracht");

  const teacherName = useMemo(() => new Map(school.teachers.map((t) => [t.id, t.name])), [school.teachers]);
  const className = useMemo(() => new Map(school.classes.map((c) => [c.id, c.name])), [school.classes]);
  const roomName = useMemo(() => new Map(school.rooms.map((r) => [r.id, r.name])), [school.rooms]);
  const roomOf = (teacherId: string) => {
    const id = school.teachers.find((t) => t.id === teacherId)?.home_room_id;
    return id ? (roomName.get(id) ?? "") : "";
  };
  const slots = eveningSlots(plan);
  const issues = useMemo(() => eveningIssues(school, plan), [school, plan]);
  const totals = eveningTotals(plan);
  const dirty = JSON.stringify(plan) !== saved;
  const wanted = plan.families.reduce((n, f) => n + f.teacherIds.length, 0);
  const load = new Map<string, number>();
  for (const f of plan.families) for (const t of f.teacherIds) load.set(t, (load.get(t) ?? 0) + 1);
  const overloaded = [...load].filter(([, n]) => n > slots).map(([t]) => teacherName.get(t) ?? "?");
  const busiest = Math.max(0, ...load.values());

  const update = (next: ParentEvening) => {
    setPlan(next);
    setMessage(null);
  };
  const changeFamily = (id: string, change: Partial<Family>) => {
    const families = plan.families.map((f) => (f.id === id ? { ...f, ...change } : f));
    const still = new Set(families.flatMap((f) => f.teacherIds.map((t) => `${f.id}#${t}`)));
    update({ ...plan, families, meetings: plan.meetings.filter((m) => still.has(`${m.familyId}#${m.teacherId}`)) });
  };
  const addFamily = () => {
    if (plan.families.length >= MAX_FAMILIES) return;
    update({ ...plan, families: [...plan.families, { id: newId(), label: "", classId: null, teacherIds: [], prefer: null }] });
  };
  const removeFamily = (id: string) => update({ ...plan, families: plan.families.filter((f) => f.id !== id), meetings: plan.meetings.filter((m) => m.familyId !== id) });
  const addPasted = () => {
    const result = parseFamilies(school, pasted);
    const room = MAX_FAMILIES - plan.families.length;
    const added = result.families.slice(0, room).map((f) => ({ ...f, id: newId() }));
    update({ ...plan, families: [...plan.families, ...added] });
    setProblems(result.problems);
    setPasted("");
    setMessage({ ok: true, text: `${added.length === 1 ? "1 gezin" : `${added.length} gezinnen`} toegevoegd.` });
  };
  const distribute = () => {
    const result = planEvening(school, plan);
    update({ ...plan, meetings: result.meetings });
    setMessage(
      result.unplaced.length === 0
        ? { ok: true, text: `Alle ${result.meetings.length} gesprekken hebben een plaats. Kijk ze na en bewaar.` }
        : { ok: false, text: `${result.unplaced.length === 1 ? "1 gesprek past" : `${result.unplaced.length} gesprekken passen`} niet. Maak de avond langer of de gesprekken korter.` },
    );
  };
  const save = () =>
    startTransition(async () => {
      const result = await saveParentEvening(organizationId, plan);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setSaved(JSON.stringify(plan));
      setMessage({ ok: true, text: "Het oudercontact is bewaard." });
      router.refresh();
    });
  const exportExcel = async () => {
    const logo = await fetchLogo();
    const bytes = writeWorkbook(parentEveningSheets(school, plan, { title: `${plan.name} ${school.name}`, logo: logo && sheetLogo(logo) }));
    downloadBlob(`${fileSlug(school.name)}-oudercontact.xlsx`, new Blob([bytes], { type: xlsxMime }));
  };

  const familyLabel = new Map(plan.families.map((f) => [f.id, f]));
  const mine = props.myTeacherId ? teacherSchedule(plan, props.myTeacherId) : [];
  const teachersWithMeetings = [...school.teachers].filter((t) => plan.meetings.some((m) => m.teacherId === t.id)).sort((a, b) => a.name.localeCompare(b.name, "nl"));
  const familiesSorted = [...plan.families].sort((a, b) => (className.get(a.classId ?? "") ?? "").localeCompare(className.get(b.classId ?? "") ?? "", "nl") || a.label.localeCompare(b.label, "nl"));

  return (
    <div data-parent-evening>
      <h1 className="text-3xl font-semibold tracking-tight">{plan.name || "Oudercontact"}</h1>
      <p className="mt-1 text-ink-soft" data-evening-label>
        {eveningLabel(plan)}
      </p>
      <p className="mt-2 max-w-prose text-ink-soft print:hidden">
        Ouders geven op een strookje door welke leerkrachten ze willen spreken. Vul die in of plak ze uit Excel. Roostr
        zet de gesprekken zo dat geen leerkracht en geen gezin twee gesprekken tegelijk heeft, dat ouders zo weinig mogelijk
        moeten wachten en dat wie vroeg of laat wil komen dat ook krijgt. Gebruik voor een leerling de voornaam en de
        eerste letter van de familienaam, of een code.
      </p>

      {props.myTeacherId && (
        <section className="mt-6 rounded-xl bg-paper p-6" aria-labelledby="my-meetings" data-my-meetings={mine.length}>
          <h2 id="my-meetings" className="text-lg font-semibold">
            Jouw gesprekken
          </h2>
          {mine.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Je hebt geen gesprekken op dit oudercontact.</p>
          ) : (
            <ol className="mt-2 flex flex-col gap-1 text-sm">
              {mine.map((m) => {
                const f = familyLabel.get(m.familyId);
                return (
                  <li key={m.familyId} className="tabular-nums">
                    <span className="font-medium">{clock(m.start)}</span> {f?.label}
                    {f?.classId && <span className="text-ink-soft"> ({className.get(f.classId)})</span>}
                  </li>
                );
              })}
            </ol>
          )}
          {mine.length > 0 && plan.date && (
            <button
              type="button"
              onClick={() => {
                const result = parentEveningIcs(school, plan, props.myTeacherId!);
                if (result.ok) downloadText(`${fileSlug(`oudercontact ${teacherName.get(props.myTeacherId!) ?? ""}`)}.ics`, result.ics, "text/calendar;charset=utf-8");
              }}
              className="mt-3 text-sm font-medium underline underline-offset-2 print:hidden"
            >
              Zet in je agenda
            </button>
          )}
        </section>
      )}

      {canEdit && (
        <section className="mt-6 flex flex-col gap-5 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="evening-setup" data-evening-setup>
          <h2 id="evening-setup" className="text-lg font-semibold">
            De avond
          </h2>
          <div className="flex flex-wrap items-end gap-4 text-sm">
            <label className="flex flex-col gap-1">
              <span className="font-medium">Naam</span>
              <input aria-label="Naam van het oudercontact" value={plan.name} maxLength={80} onChange={(e) => update({ ...plan, name: e.target.value })} className={`${field} w-56`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">Datum</span>
              <input type="date" aria-label="Datum van het oudercontact" value={plan.date} onChange={(e) => update({ ...plan, date: e.target.value })} className={field} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">Van</span>
              <input type="time" aria-label="Begin van het oudercontact" value={plan.start} onChange={(e) => e.target.value && update({ ...plan, start: e.target.value })} className={field} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">Tot</span>
              <input type="time" aria-label="Einde van het oudercontact" value={plan.end} onChange={(e) => e.target.value && update({ ...plan, end: e.target.value })} className={field} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">Eén gesprek duurt</span>
              <select aria-label="Duur van een gesprek" value={plan.minutes} onChange={(e) => update({ ...plan, minutes: Number(e.target.value) })} className={field}>
                {[...new Set([...durations, plan.minutes])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m} minuten
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-sm" data-evening-capacity>
            Elke leerkracht heeft plaats voor {slots} {slots === 1 ? "gesprek" : "gesprekken"}. {plan.families.length === 1 ? "1 gezin" : `${plan.families.length} gezinnen`} vragen samen{" "}
            {wanted === 1 ? "1 gesprek" : `${wanted} gesprekken`}
            {busiest > 0 && `, de drukste leerkracht heeft er ${busiest}`}.
            {overloaded.length > 0 && <span className="text-alarm"> Te veel voor één avond: {overloaded.join(", ")}.</span>}
          </p>

          <div className="flex flex-col gap-2 text-sm">
            <h3 className="font-semibold">Gezinnen</h3>
            {plan.families.length === 0 && <p className="text-ink-soft">Nog geen gezinnen. Voeg ze toe of plak ze uit Excel.</p>}
            <ul className="flex flex-col gap-3">
              {plan.families.map((f, i) => {
                const ofClass = f.classId ? teachersOfClass(school, f.classId) : [];
                const shown = [...new Set([...ofClass, ...f.teacherIds])];
                const label = f.label || `gezin ${i + 1}`;
                return (
                  <li key={f.id} className="flex flex-col gap-1.5 border-b border-rule/60 pb-3" data-family={f.label}>
                    <div className="flex flex-wrap items-center gap-3">
                      <input aria-label={`Naam of code van leerling ${i + 1}`} placeholder="naam of code" value={f.label} maxLength={MAX_LABEL} onChange={(e) => changeFamily(f.id, { label: e.target.value })} className={`${field} w-44`} />
                      <select aria-label={`Klas van ${label}`} value={f.classId ?? ""} onChange={(e) => changeFamily(f.id, { classId: e.target.value || null })} className={field}>
                        <option value="">geen klas</option>
                        {school.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <select aria-label={`Voorkeur van ${label}`} value={f.prefer ?? ""} onChange={(e) => changeFamily(f.id, { prefer: (e.target.value || null) as Preference })} className={field}>
                        <option value="">geen voorkeur</option>
                        <option value="vroeg">liefst vroeg</option>
                        <option value="laat">liefst laat</option>
                      </select>
                      <select
                        aria-label={`Andere leerkracht voor ${label}`}
                        value=""
                        onChange={(e) => e.target.value && changeFamily(f.id, { teacherIds: [...f.teacherIds, e.target.value] })}
                        className={field}
                      >
                        <option value="">andere leerkracht…</option>
                        {school.teachers
                          .filter((t) => !shown.includes(t.id))
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                      </select>
                      <button type="button" onClick={() => removeFamily(f.id)} aria-label={`${label} verwijderen`} className="font-medium text-alarm underline underline-offset-2">
                        Verwijderen
                      </button>
                    </div>
                    {shown.length > 0 && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {shown.map((t) => (
                          <label key={t} className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              aria-label={`${label} wil ${teacherName.get(t)} spreken`}
                              checked={f.teacherIds.includes(t)}
                              onChange={(e) => changeFamily(f.id, { teacherIds: e.target.checked ? [...f.teacherIds, t] : f.teacherIds.filter((x) => x !== t) })}
                              className="accent-ink"
                            />
                            {teacherName.get(t)}
                          </label>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-4">
              <button type="button" onClick={addFamily} className="font-medium underline underline-offset-2">
                Gezin toevoegen
              </button>
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer font-medium">Plakken uit Excel</summary>
              <p className="mt-2 text-ink-soft">Kolommen: leerling, klas, leerkrachten (met komma&apos;s) en eventueel de voorkeur (vroeg of laat).</p>
              <textarea
                aria-label="Geplakte strookjes"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={5}
                className={`${field} mt-2 w-full max-w-3xl font-mono text-xs`}
                placeholder={"Lotte V.\t1A\tPeeters, Claes\tvroeg"}
              />
              <div className="mt-2">
                <button type="button" onClick={addPasted} disabled={!pasted.trim()} className="rounded-md border border-ink px-3 py-1.5 font-medium disabled:opacity-50">
                  Gezinnen toevoegen
                </button>
              </div>
              {problems.length > 0 && (
                <ul className="mt-2 text-alarm" data-paste-problems>
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </details>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={distribute} disabled={wanted === 0 || slots === 0} className="rounded-md border border-ink px-4 py-2 text-sm font-semibold disabled:opacity-50">
              Gesprekken verdelen
            </button>
            <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:opacity-50">
              {pending ? "Bezig…" : "Oudercontact bewaren"}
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

      {canEdit && issues.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1 rounded-xl border border-alarm/40 p-4 text-sm text-alarm print:hidden" data-evening-issues>
          {issues.map((i) => (
            <li key={i.text}>{i.text}</li>
          ))}
        </ul>
      )}

      {canEdit && plan.meetings.length > 0 && (
        <section className="mt-6" aria-labelledby="evening-overview" data-evening-overview>
          <div className="flex flex-wrap items-baseline justify-between gap-3 print:hidden">
            <h2 id="evening-overview" className="text-lg font-semibold">
              Overzicht
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <div className="flex rounded-lg bg-mist p-0.5" role="group" aria-label="Weergave">
                {(
                  [
                    ["leerkracht", "Per leerkracht"],
                    ["gezin", "Briefjes voor de ouders"],
                  ] as const
                ).map(([v, text]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={view === v}
                    onClick={() => setView(v)}
                    className={`rounded-md px-3 py-1 font-medium ${view === v ? "bg-paper shadow-sm" : "text-ink-soft hover:text-ink"}`}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <button type="button" onClick={exportExcel} className="font-medium underline underline-offset-2">
                Naar Excel
              </button>
              <button type="button" onClick={() => window.print()} className="font-medium underline underline-offset-2">
                Afdrukken
              </button>
            </div>
          </div>
          <p className="mt-1 text-sm text-ink-soft print:hidden" data-evening-totals>
            {totals.meetings === 1 ? "1 gesprek" : `${totals.meetings} gesprekken`}.{" "}
            {totals.waiting === 0 ? "Geen enkel gezin moet wachten tussen twee gesprekken." : `Samen wachten de gezinnen ${totals.waiting} keer een gesprek lang.`}
            {totals.notPreferred > 0 && ` ${totals.notPreferred === 1 ? "1 gezin krijgt" : `${totals.notPreferred} gezinnen krijgen`} niet het gevraagde deel van de avond.`}
          </p>

          {view === "leerkracht" ? (
            <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-2">
              {teachersWithMeetings.map((t) => (
                <div key={t.id} className="break-inside-avoid" data-teacher-meetings={t.name}>
                  <h3 className="text-sm font-semibold">
                    {t.name}
                    {roomOf(t.id) && <span className="font-normal text-ink-soft">, {roomOf(t.id)}</span>}
                  </h3>
                  <ol className="mt-1 text-sm">
                    {teacherSchedule(plan, t.id).map((m) => {
                      const f = familyLabel.get(m.familyId);
                      return (
                        <li key={m.familyId} className="flex gap-3 border-b border-rule/60 py-0.5 tabular-nums">
                          <span className="w-12">{clock(m.start)}</span>
                          <span>
                            {f?.label}
                            {f?.classId && <span className="text-ink-soft"> ({className.get(f.classId)})</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
              {familiesSorted.map((f) => {
                const schedule = familySchedule(plan, f.id);
                if (schedule.meetings.length === 0) return null;
                return (
                  <div key={f.id} className="break-inside-avoid rounded-lg border border-rule p-4" data-family-slip={f.label}>
                    <p className="text-xs text-ink-soft">
                      {school.name}, {eveningLabel(plan)}
                    </p>
                    <h3 className="mt-1 font-semibold">
                      Oudercontact voor {f.label}
                      {f.classId && ` (${className.get(f.classId)})`}
                    </h3>
                    <ol className="mt-2 text-sm">
                      {schedule.meetings.map((m) => (
                        <li key={m.teacherId} className="flex gap-3 tabular-nums">
                          <span className="w-24">
                            {clock(m.start)} tot {clock(m.end)}
                          </span>
                          <span>
                            {teacherName.get(m.teacherId)}
                            {roomOf(m.teacherId) && <span className="text-ink-soft">, {roomOf(m.teacherId)}</span>}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
