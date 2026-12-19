"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveActivityPlan } from "@/app/scholen/activity-actions";
import { activityWhen, sortedActivities, type Activity, type ActivityPlan } from "@/lib/activities";
import type { DayPart } from "@/lib/types";

type Props = {
  organizationId: string;
  classes: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  initial: ActivityPlan;
};

const field = "rounded-md border border-rule bg-paper px-2 py-1 text-sm";
const newId = () => `a${Math.random().toString(36).slice(2, 10)}`;

/** Uitstappen, sportdag en andere activiteiten toevoegen of weghalen. Elke wijziging wordt meteen bewaard. */
export function ActivityEditor({ organizationId, classes, teachers, initial }: Props) {
  const router = useRouter();
  const [plan, setPlan] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [until, setUntil] = useState("");
  const [part, setPart] = useState<DayPart | "">("");
  const [classIds, setClassIds] = useState<string[]>([]);
  const [teacherIds, setTeacherIds] = useState<string[]>([]);

  const className = new Map(classes.map((c) => [c.id, c.name]));
  const teacherName = new Map(teachers.map((t) => [t.id, t.name]));
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const store = (next: ActivityPlan, done: string, after?: () => void) =>
    startTransition(async () => {
      const result = await saveActivityPlan(organizationId, next);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setPlan(next);
      setMessage({ ok: true, text: done });
      after?.();
      router.refresh();
    });

  const add = () => {
    const activity: Activity = {
      id: newId(),
      name: name.trim(),
      date,
      until: until && until > date ? until : null,
      part: until && until > date ? null : part || null,
      classIds,
      teacherIds,
    };
    store({ activities: [...plan.activities, activity] }, `${activity.name} staat in de kalender.`, () => {
      setName("");
      setUntil("");
      setPart("");
      setClassIds([]);
      setTeacherIds([]);
    });
  };
  const remove = (a: Activity) => {
    if (!window.confirm(`${a.name} weghalen?`)) return;
    store({ activities: plan.activities.filter((x) => x.id !== a.id) }, `${a.name} is weg.`);
  };

  return (
    <section className="mt-8 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="activities-title" data-activities={plan.activities.length}>
      <h2 id="activities-title" className="text-lg font-semibold">
        Uitstappen en activiteiten
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Een uitstap, sportdag of schoolreis. De lessen van de klassen die meegaan, vallen die dag weg bij Vervangingen, Mijn dag en op het
        scherm. Wie begeleidt, meld je bij Vervangingen in één klik afwezig voor de andere lessen.
      </p>

      {plan.activities.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2 text-sm">
          {sortedActivities(plan).map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 border-b border-rule/60 pb-2" data-activity={a.name}>
              <span className="font-semibold">{a.name}</span>
              <span>{activityWhen(a)}</span>
              {a.classIds.length > 0 && <span className="text-ink-soft">{a.classIds.map((c) => className.get(c) ?? "?").join(", ")}</span>}
              {a.teacherIds.length > 0 && <span className="text-ink-soft">begeleiding: {a.teacherIds.map((t) => teacherName.get(t) ?? "?").join(", ")}</span>}
              <button type="button" onClick={() => remove(a)} disabled={pending} aria-label={`${a.name} weghalen`} className="ml-auto text-xs font-medium text-alarm underline underline-offset-2">
                weg
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-col gap-3 text-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="font-medium">Naam</span>
            <input aria-label="Naam van de activiteit" placeholder="bv. Sportdag" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={`${field} w-56`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Datum</span>
            <input type="date" aria-label="Datum van de activiteit" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Tot en met (meerdere dagen)</span>
            <input type="date" aria-label="Laatste dag van de activiteit" value={until} min={date} onChange={(e) => setUntil(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Wanneer</span>
            <select aria-label="Dagdeel van de activiteit" value={until && until > date ? "" : part} disabled={!!until && until > date} onChange={(e) => setPart(e.target.value as DayPart | "")} className={field}>
              <option value="">de hele dag</option>
              <option value="voormiddag">voormiddag</option>
              <option value="namiddag">namiddag</option>
            </select>
          </label>
        </div>
        <fieldset>
          <legend className="font-medium">Klassen die meegaan</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {classes.map((c) => (
              <label key={c.id} className="flex items-center gap-1.5">
                <input type="checkbox" checked={classIds.includes(c.id)} onChange={() => setClassIds(toggle(classIds, c.id))} className="accent-ink" />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
        <details>
          <summary className="cursor-pointer font-medium">Wie begeleidt{teacherIds.length > 0 ? ` (${teacherIds.length})` : ""}</summary>
          <div className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-3 lg:grid-cols-4">
            {teachers.map((t) => (
              <label key={t.id} className="flex items-center gap-1.5">
                <input type="checkbox" aria-label={`${t.name} begeleidt`} checked={teacherIds.includes(t.id)} onChange={() => setTeacherIds(toggle(teacherIds, t.id))} className="accent-ink" />
                {t.name}
              </label>
            ))}
          </div>
        </details>
        <div>
          <button type="button" onClick={add} disabled={pending || !name.trim() || !date} className="rounded-md bg-ink px-4 py-2 font-semibold text-paper disabled:opacity-50">
            {pending ? "Bezig…" : "Activiteit toevoegen"}
          </button>
        </div>
      </div>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
