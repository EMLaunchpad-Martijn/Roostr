"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveMeetingPlan } from "@/app/scholen/meeting-actions";
import type { CarePlan } from "@/lib/care";
import { ordinal } from "@/lib/lesson-table";
import {
  classTeam,
  isStandby,
  MAX_MEETINGS,
  MAX_SESSIONS,
  MAX_STANDBY_SESSIONS,
  maxSessions,
  planStandby,
  meetingConflicts,
  meetingOptions,
  meetingsOf,
  NAME_MAX,
  type Meeting,
  type MeetingOption,
  type MeetingPlan,
} from "@/lib/meetings";
import type { SchoolData } from "@/lib/school-schema";
import type { Placement, Slot } from "@/lib/types";

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  placements: Placement[];
  published: { name: string } | null;
  care: CarePlan | null;
  initial: MeetingPlan;
  canEdit: boolean;
  myTeacherId: string | null;
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
const newId = () => `m${Math.random().toString(36).slice(2, 10)}`;

export function MeetingPlanner(props: Props) {
  const { organizationId, school, placements, published, care, canEdit } = props;
  const router = useRouter();
  const [plan, setPlan] = useState<MeetingPlan>(props.initial);
  const [saved, setSaved] = useState(() => JSON.stringify(props.initial));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [draft, setDraft] = useState<{ name: string; sessions: number; staffIds: string[] }>({ name: "", sessions: 1, staffIds: [] });
  const [standbyDraft, setStandbyDraft] = useState<{ staffId: string; sessions: number }>({ staffId: "", sessions: 2 });

  const staff = useMemo(() => [...school.teachers].sort((a, b) => a.name.localeCompare(b.name, "nl")), [school.teachers]);
  const staffName = (id: string) => school.teachers.find((t) => t.id === id)?.name ?? "?";
  const slotName = (s: Slot) => `${school.grid.days[s.day]} ${ordinal(String(s.period + 1))} lesuur`;
  const conflicts = useMemo(() => meetingConflicts(school, placements, care, plan), [school, placements, care, plan]);
  const dirty = JSON.stringify(plan) !== saved;

  const update = (next: MeetingPlan) => {
    setPlan(next);
    setMessage(null);
  };
  const change = (id: string, patch: Partial<Meeting>) => update({ meetings: plan.meetings.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const add = () => {
    const name = draft.name.trim().slice(0, NAME_MAX);
    if (!name || draft.staffIds.length < 2 || plan.meetings.length >= MAX_MEETINGS) return;
    update({ meetings: [...plan.meetings, { id: newId(), name, staffIds: draft.staffIds, sessions: draft.sessions, slots: [] }] });
    setDraft({ name: "", sessions: 1, staffIds: [] });
  };
  const addStandby = () => {
    if (!standbyDraft.staffId || plan.meetings.length >= MAX_MEETINGS) return;
    update({ meetings: [...plan.meetings, { id: newId(), kind: "permanentie", name: "Permanentie", staffIds: [standbyDraft.staffId], sessions: standbyDraft.sessions, slots: [] }] });
    setStandbyDraft({ ...standbyDraft, staffId: "" });
  };
  const meetings = plan.meetings.filter((m) => !isStandby(m));
  const standbys = plan.meetings.filter(isStandby);
  const standbyShort = standbys.reduce((n, m) => n + Math.max(0, m.sessions - m.slots.length), 0);
  const fillTeam = (classId: string) => {
    const klas = school.classes.find((c) => c.id === classId);
    if (!klas) return;
    setDraft({ ...draft, name: draft.name.trim() || `MDO ${klas.name}`, staffIds: classTeam(school, care, classId) });
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveMeetingPlan(organizationId, plan);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setSaved(JSON.stringify(plan));
      setMessage({ ok: true, text: "Het overleg is bewaard." });
      router.refresh();
    });

  const mine = meetingsOf(plan, props.myTeacherId ?? "");

  return (
    <div data-meetings>
      <h1 className="text-3xl font-semibold tracking-tight">Overleg</h1>
      <p className="mt-2 max-w-prose text-ink-soft print:hidden">
        Een vast lesuur per week waarop een groep collega&apos;s samen vrij is: het multidisciplinair overleg (MDO) van een klasteam, een vakgroep of
        een werkgroep. Roostr zoekt uren waarop iedereen vrij is en houdt de gekozen uren vrij wanneer je een nieuw rooster berekent.
      </p>

      {props.myTeacherId && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="my-meetings" data-my-meetings={mine.length}>
          <h2 id="my-meetings" className="text-lg font-semibold">
            Jouw overleg
          </h2>
          {mine.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Je hebt geen vast overleg en geen permanentie.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {mine.map(({ meeting, slot }) => (
                <li key={`${meeting.id}-${slot.day}-${slot.period}`}>
                  <span className="font-medium">{slotName(slot)}</span>: {meeting.name}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!published && (
        <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-no-published>
          Er is nog geen gepubliceerd rooster: Roostr kan nog niet zien wie wanneer les geeft. Kies de uren zelf; ze blijven vrij in het rooster dat je{" "}
          <Link href={`/scholen/${organizationId}`} className="font-medium underline underline-offset-2">
            berekent
          </Link>
          .
        </p>
      )}

      {canEdit && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="meeting-new">
          <h2 id="meeting-new" className="text-lg font-semibold">
            Overleg toevoegen
          </h2>
          <form
            className="mt-3 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm">
                Naam
                <input
                  value={draft.name}
                  maxLength={NAME_MAX}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="bv. MDO 1A of vakgroep Nederlands"
                  className={`${field} w-72`}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Lesuren per week
                <input
                  type="number"
                  min={1}
                  max={MAX_SESSIONS}
                  value={draft.sessions}
                  onChange={(e) => setDraft({ ...draft, sessions: Math.max(1, Math.min(MAX_SESSIONS, Number(e.target.value) || 1)) })}
                  className={`${field} w-20`}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Klasteam kiezen
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) fillTeam(e.target.value);
                  }}
                  className={field}
                >
                  <option value="">Wie lesgeeft of begeleidt in…</option>
                  {school.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <StaffPicker legend="Wie neemt deel?" staff={staff} selected={draft.staffIds} onChange={(staffIds) => setDraft({ ...draft, staffIds })} />
            <div>
              <button type="submit" disabled={!draft.name.trim() || draft.staffIds.length < 2} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
                Toevoegen
              </button>
              {draft.staffIds.length < 2 && <span className="ml-3 text-sm text-ink-soft">Kies minstens twee collega&apos;s.</span>}
            </div>
          </form>
        </section>
      )}

      {meetings.length > 0 && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="meeting-list">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="meeting-list" className="text-lg font-semibold">
              Overlegmomenten
            </h2>
            <p className="text-sm text-ink-soft" data-meeting-conflicts={conflicts.filter((c) => !isStandby(c.meeting)).length}>
              {conflicts.filter((c) => !isStandby(c.meeting)).length === 0 ? "Iedereen kan op de gekozen uren." : conflicts.filter((c) => !isStandby(c.meeting)).length === 1
                  ? "Op 1 gekozen uur kan niet iedereen."
                  : `Op ${conflicts.filter((c) => !isStandby(c.meeting)).length} gekozen uren kan niet iedereen.`}
            </p>
          </div>
          <ul className="mt-4 flex flex-col divide-y divide-rule">
            {meetings.map((m) => (
              <MeetingRow
                key={m.id}
                meeting={m}
                plan={plan}
                school={school}
                placements={placements}
                care={care}
                staff={staff}
                canEdit={canEdit}
                staffName={staffName}
                slotName={slotName}
                conflicts={conflicts.filter((c) => c.meeting.id === m.id)}
                onChange={(patch) => change(m.id, patch)}
                onRemove={() => update({ meetings: plan.meetings.filter((x) => x.id !== m.id) })}
              />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="standby" data-standby-list={standbys.length}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="standby" className="text-lg font-semibold">
            Permanentie
          </h2>
          {standbys.length > 0 && (
            <p className="text-sm text-ink-soft" data-standby-short={standbyShort}>
              {standbyShort === 0 ? "Alle uren zijn gekozen." : standbyShort === 1 ? "Nog 1 uur te kiezen." : `Nog ${standbyShort} uren te kiezen.`}
            </p>
          )}
        </div>
        <p className="mt-1 max-w-prose text-sm text-ink-soft">
          Collega&apos;s die op een vast uur klaarstaan om te vervangen. Bij een afwezigheid stelt Roostr hen eerst voor, en een nieuw rooster houdt die uren vrij.
        </p>
        {canEdit && (
          <form
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              addStandby();
            }}
          >
            <label className="flex flex-col gap-1 text-sm">
              Collega
              <select aria-label="Collega voor permanentie" value={standbyDraft.staffId} onChange={(e) => setStandbyDraft({ ...standbyDraft, staffId: e.target.value })} className={field}>
                <option value="">Kies…</option>
                {staff.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Uren per week
              <input
                type="number"
                min={1}
                max={MAX_STANDBY_SESSIONS}
                aria-label="Uren per week permanentie"
                value={standbyDraft.sessions}
                onChange={(e) => setStandbyDraft({ ...standbyDraft, sessions: Math.max(1, Math.min(MAX_STANDBY_SESSIONS, Number(e.target.value) || 1)) })}
                className={`${field} w-20`}
              />
            </label>
            <button type="submit" disabled={!standbyDraft.staffId} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
              Permanentie toevoegen
            </button>
            {standbyShort > 0 && (
              <button
                type="button"
                onClick={() => update(planStandby(school, placements, care, plan))}
                className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]"
              >
                Verdeel de permanenties
              </button>
            )}
          </form>
        )}
        {standbys.length > 0 ? (
          <ul className="mt-4 flex flex-col divide-y divide-rule">
            {standbys.map((m) => (
              <MeetingRow
                key={m.id}
                meeting={m}
                plan={plan}
                school={school}
                placements={placements}
                care={care}
                staff={staff}
                canEdit={canEdit}
                staffName={staffName}
                slotName={slotName}
                conflicts={conflicts.filter((c) => c.meeting.id === m.id)}
                onChange={(patch) => change(m.id, patch)}
                onRemove={() => update({ meetings: plan.meetings.filter((x) => x.id !== m.id) })}
              />
            ))}
          </ul>
        ) : (
          !canEdit && <p className="mt-3 text-sm">Er is nog geen permanentie gepland.</p>
        )}
      </section>

      {plan.meetings.some((m) => m.slots.length > 0) && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:mt-0 print:p-0" aria-labelledby="meeting-week">
          <h2 id="meeting-week" className="text-lg font-semibold">
            Weekoverzicht
          </h2>
          <div className="mt-2 overflow-x-auto" tabIndex={0} aria-label="Weekoverzicht van het overleg">
            <table className="w-full min-w-[40rem] table-fixed border-collapse text-left text-sm" data-meeting-week>
              <thead>
                <tr className="border-b border-rule text-ink-soft">
                  <th className="w-28 py-1.5 pr-3 font-medium">Lesuur</th>
                  {school.grid.days.map((d) => (
                    <th key={d} className="py-1.5 pr-3 font-medium">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {school.grid.periods.map((time, period) => (
                  <tr key={period} className="border-b border-rule">
                    <th scope="row" className="py-1.5 pr-3 font-medium">
                      {ordinal(String(period + 1))} <span className="font-normal text-ink-soft">({time})</span>
                    </th>
                    {school.grid.days.map((d, day) => {
                      const here = plan.meetings.filter((m) => m.slots.some((s) => s.day === day && s.period === period));
                      const standbyHere = here.filter(isStandby).flatMap((m) => m.staffIds.map(staffName));
                      return (
                        <td key={d} className="py-1.5 pr-3">
                          {here
                            .filter((m) => !isStandby(m))
                            .map((m) => m.name)
                            .join(", ")}
                          {standbyHere.length > 0 && <span className="block text-ink-soft">Permanentie: {standbyHere.join(", ")}</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-6 hidden text-xs print:block">{school.name}, overleg{published ? ` volgens het rooster “${published.name}”` : ""}.</p>
        </section>
      )}

      {!canEdit && meetings.length === 0 && <p className="mt-6 rounded-xl bg-paper p-6">Er is nog geen overleg gepland.</p>}

      <div className="mt-6 flex flex-wrap items-center gap-4 print:hidden">
        {canEdit && (
          <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-lg bg-ink px-5 py-2.5 font-medium text-paper disabled:opacity-60">
            {pending ? "Bezig met bewaren…" : "Overleg bewaren"}
          </button>
        )}
        {plan.meetings.some((m) => m.slots.length > 0) && (
          <button type="button" onClick={() => window.print()} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
            Afdrukken
          </button>
        )}
        {message && (
          <p role="status" className={`text-sm ${message.ok ? "text-ink-soft" : "font-medium text-alarm"}`}>
            {message.text}
          </p>
        )}
        {canEdit && dirty && !message && <p className="text-sm text-ink-soft">Niet bewaard.</p>}
      </div>
    </div>
  );
}

function StaffPicker({ legend, staff, selected, onChange }: { legend: string; staff: SchoolData["teachers"]; selected: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset>
      <legend className="text-sm">
        {legend} <span className="text-ink-soft">({selected.length} gekozen)</span>
      </legend>
      <div className="mt-2 grid max-h-56 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto text-sm sm:grid-cols-3 lg:grid-cols-4">
        {staff.map((t) => (
          <label key={t.id} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={selected.includes(t.id)}
              onChange={(e) => onChange(e.target.checked ? [...selected, t.id] : selected.filter((id) => id !== t.id))}
            />
            {t.name}
            {t.role && t.role !== "leerkracht" ? <span className="text-ink-soft">({t.role})</span> : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function MeetingRow(props: {
  meeting: Meeting;
  plan: MeetingPlan;
  school: SchoolData;
  placements: Placement[];
  care: CarePlan | null;
  staff: SchoolData["teachers"];
  canEdit: boolean;
  staffName: (id: string) => string;
  slotName: (s: Slot) => string;
  conflicts: { slot: Slot; blockers: { staffId: string; reason: string }[] }[];
  onChange: (patch: Partial<Meeting>) => void;
  onRemove: () => void;
}) {
  const { meeting, canEdit, staffName, slotName } = props;
  const standby = isStandby(meeting);
  // Bij permanentie heet de rij naar de collega.
  const title = standby ? staffName(meeting.staffIds[0] ?? "") : meeting.name;
  const label = standby ? `de permanentie van ${title}` : title;
  const [editing, setEditing] = useState(false);
  const short = meeting.sessions - meeting.slots.length;
  const options = useMemo(
    () => (canEdit && short > 0 ? meetingOptions(props.school, props.placements, props.care, props.plan, meeting) : []),
    [canEdit, short, props.school, props.placements, props.care, props.plan, meeting],
  );
  const free = options.filter((o) => o.blockers.length === 0 && !meeting.slots.some((s) => s.day === o.day && s.period === o.period)).slice(0, 5);
  const almost = options.filter((o) => o.blockers.length > 0 && o.blockers.length <= 2).slice(0, 3);
  const choose = (o: Slot) => props.onChange({ slots: [...meeting.slots, { day: o.day, period: o.period }] });
  const names = meeting.staffIds.map(staffName);

  return (
    <li className="py-4" data-meeting={standby ? undefined : meeting.name} data-standby={standby ? title : undefined}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h3 className="font-medium">{title}</h3>
          <p className="text-sm text-ink-soft">
            {standby ? "Permanentie" : `${names.length} collega's: ${names.join(", ")}`}
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              Lesuren per week
              <input
                type="number"
                min={1}
                max={maxSessions(meeting)}
                value={meeting.sessions}
                onChange={(e) => {
                  const sessions = Math.max(1, Math.min(maxSessions(meeting), Number(e.target.value) || 1));
                  props.onChange({ sessions, slots: meeting.slots.slice(0, sessions) });
                }}
                className={`${field} w-16`}
                aria-label={`Lesuren per week voor ${standby ? `de permanentie van ${title}` : title}`}
              />
            </label>
            {!standby && (
              <button type="button" onClick={() => setEditing(!editing)} className="font-medium underline underline-offset-2" aria-expanded={editing}>
                Collega&apos;s
              </button>
            )}
            <button type="button" onClick={props.onRemove} className="font-medium text-alarm underline underline-offset-2" aria-label={`${standby ? `Permanentie van ${title}` : title} verwijderen`}>
              Verwijderen
            </button>
          </div>
        )}
      </div>
      {editing && canEdit && (
        <div className="mt-3">
          <StaffPicker
            legend={`Wie neemt deel aan ${meeting.name}?`}
            staff={props.staff}
            selected={meeting.staffIds}
            onChange={(staffIds) => staffIds.length >= 1 && props.onChange({ staffIds })}
          />
        </div>
      )}

      {meeting.slots.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5 text-sm">
          {meeting.slots.map((s) => {
            const conflict = props.conflicts.find((c) => c.slot.day === s.day && c.slot.period === s.period);
            return (
              <li key={`${s.day}-${s.period}`} className="flex flex-wrap items-baseline gap-x-3" data-meeting-slot={`${s.day}-${s.period}`} data-ok={conflict ? "nee" : "ja"}>
                <span className="font-medium">{slotName(s)}</span>
                {conflict ? (
                  <span className="font-medium text-alarm">{conflict.blockers.map((b) => `${staffName(b.staffId)} ${b.reason}`).join("; ")}</span>
                ) : (
                  <span className="text-ink-soft">{standby ? "vrij" : "iedereen kan"}</span>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => props.onChange({ slots: meeting.slots.filter((x) => x !== s) })}
                    className="underline underline-offset-2"
                    aria-label={`${slotName(s)} weghalen bij ${label}`}
                  >
                    weghalen
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && short > 0 && (
        <div className="mt-3 text-sm">
          <p className="font-medium" data-meeting-short={short}>
            {short === 1 ? "Nog 1 lesuur kiezen." : `Nog ${short} lesuren kiezen.`}
            {free.length > 0
              ? standby
                ? ` ${title} is vrij op:`
                : " Iedereen kan op:"
              : props.placements.length > 0
                ? standby
                  ? ` ${title} heeft geen vrij lesuur meer.`
                  : " Er is geen lesuur waarop iedereen vrij is."
                : ""}
          </p>
          {free.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {free.map((o) => (
                <OptionButton key={`${o.day}-${o.period}`} option={o} label={slotName(o)} meeting={label} onChoose={() => choose(o)} />
              ))}
            </ul>
          )}
          {free.length === 0 && almost.length > 0 && (
            <>
              <p className="mt-2 text-ink-soft">Bijna: kies een van deze uren en spreek iets af met wie dan niet kan, of laat Roostr het uur vrijhouden in het volgende rooster.</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {almost.map((o) => (
                  <li key={`${o.day}-${o.period}`} className="flex flex-wrap items-baseline gap-x-3" data-meeting-almost={`${o.day}-${o.period}`}>
                    <button type="button" onClick={() => choose(o)} className="rounded-md px-2.5 py-1 font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]" aria-label={`${slotName(o)} kiezen voor ${label}`}>
                      {slotName(o)}
                    </button>
                    <span className="text-ink-soft">{o.blockers.map((b) => `${staffName(b.staffId)} ${b.reason}`).join("; ")}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <label className="mt-3 flex items-center gap-2">
            Zelf een uur kiezen
            <select
              value=""
              onChange={(e) => {
                const [day, period] = e.target.value.split("-").map(Number);
                if (!Number.isNaN(day) && !Number.isNaN(period)) choose({ day, period });
              }}
              className={field}
              aria-label={`Zelf een uur kiezen voor ${label}`}
            >
              <option value="">Kies…</option>
              {props.school.grid.days.map((d, day) =>
                props.school.grid.periods.map((_, period) =>
                  props.school.grid.closed.some((c) => c.day === day && c.period === period) || meeting.slots.some((s) => s.day === day && s.period === period) ? null : (
                    <option key={`${day}-${period}`} value={`${day}-${period}`}>
                      {slotName({ day, period })}
                    </option>
                  ),
                ),
              )}
            </select>
          </label>
        </div>
      )}
    </li>
  );
}

function OptionButton({ option, label, meeting, onChoose }: { option: MeetingOption; label: string; meeting: string; onChoose: () => void }) {
  return (
    <li data-meeting-option={`${option.day}-${option.period}`}>
      <button
        type="button"
        onClick={onChoose}
        className="flex flex-col items-start rounded-lg px-3 py-1.5 text-left shadow-[inset_0_0_0_1px_var(--color-ink)]"
        title={`${label} kiezen voor ${meeting}`}
      >
        <span className="font-medium">{label}</span>
        {option.notes.length > 0 && <span className="text-xs text-ink-soft">{option.notes.join("; ")}</span>}
      </button>
    </li>
  );
}
