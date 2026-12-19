"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveCarePlan } from "@/app/scholen/care-actions";
import {
  careHours,
  careIssues,
  careWhen,
  sessionsText,
  careLoad,
  careLoadText,
  careOf,
  careOptionsFor,
  LABEL_MAX,
  MAX_ITEMS,
  MAX_SESSIONS,
  planCare,
  subjectsOfClasses,
  MAX_CLASSES,
  type CareAway,
  type CareOption,
  type CareItem,
  type CarePlan,
  type CareSlot,
  type StudentAway,
  MAX_AWAY_SLOTS,
} from "@/lib/care";
import { awayColumns, parseAwayRows } from "@/lib/away-import";
import { careColumns, parseCareRows } from "@/lib/care-import";
import { pasteTemplate } from "@/lib/paste-template";
import { careSheets } from "@/lib/daily-sheets";
import { downloadBlob, downloadText, fetchLogo, fileSlug } from "@/lib/export";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";
import { careIcs } from "@/lib/ical";
import { ordinal } from "@/lib/lesson-table";
import type { SchoolData } from "@/lib/school-schema";
import { stageWhen, studentStages, type StagePlacement, type StagePlan } from "@/lib/stages";
import { missedPerWeek, missedText, missesMuch, studentSummaries } from "@/lib/student-week";
import { knownStudents, studentKey, type KnownStudent } from "@/lib/students";
import type { Placement } from "@/lib/types";
import { StudentSuggestions } from "./StudentSuggestions";

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  placements: Placement[];
  published: { name: string } | null;
  initial: CarePlan;
  canEdit: boolean;
  // Beheerder, roostermaker en directie zien alle begeleidingen; de anderen alleen hun eigen.
  seesAll: boolean;
  myTeacherId: string | null;
  // De stages van de school, om de stagedagen van een leerling over te slaan.
  stagePlan: StagePlan;
  // Voor een klastitularis (die de begeleiding niet regelt): de leerlingen van de eigen klas(sen), alleen om te bekijken.
  myClass?: { classIds: string[]; care: CarePlan } | null;
  today: string;
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
const newId = () => `c${Math.random().toString(36).slice(2, 10)}`;
const roleOrder = { therapeut: 0, begeleider: 1, leerkracht: 2 } as const;

export function CarePlanner(props: Props) {
  const { organizationId, school, placements, published, canEdit, seesAll } = props;
  const router = useRouter();
  const [plan, setPlan] = useState<CarePlan>(props.initial);
  const [saved, setSaved] = useState(() => JSON.stringify(props.initial));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const staff = useMemo(
    () => [...school.teachers].sort((a, b) => roleOrder[a.role ?? "leerkracht"] - roleOrder[b.role ?? "leerkracht"] || a.name.localeCompare(b.name, "nl")),
    [school.teachers],
  );
  const [draft, setDraft] = useState({ staffId: staff.find((t) => t.role === "therapeut")?.id ?? staff[0]?.id ?? "", label: "", classId: school.classes[0]?.id ?? "", sessions: 1 });

  const staffName = (id: string) => school.teachers.find((t) => t.id === id)?.name ?? "?";
  const className = (id: string) => school.classes.find((c) => c.id === id)?.name ?? "?";
  const classesName = (ids: string[]) => {
    const names = ids.map(className);
    return names.length <= 1 ? (names[0] ?? "?") : `${names.slice(0, -1).join(", ")} en ${names.at(-1)}`;
  };
  const slotName = (s: { day: number; period: number }) => `${school.grid.days[s.day]} ${ordinal(String(s.period + 1))} lesuur`;
  const issues = useMemo(() => careIssues(school, placements, plan), [school, placements, plan]);
  // De stages van elke leerling met begeleiding (die nog niet voorbij zijn), per weekdag.
  const stagesOf = useMemo(
    () => new Map(plan.items.map((i) => [i.id, studentStages(school, props.stagePlan, i.label, i.classIds, props.today).byDay])),
    [school, plan.items, props.stagePlan, props.today],
  );
  // De leerlingen die Roostr al kent (Begeleiding, Niet altijd op school, Stages): suggesties bij het invullen.
  const known = useMemo(() => knownStudents(plan, props.stagePlan), [plan, props.stagePlan]);
  const students = useMemo(() => studentSummaries(school, plan, props.stagePlan, props.today), [school, plan, props.stagePlan, props.today]);
  // Klassen met minstens één leerling (geen groepje) met een bewaarde begeleiding of een stage: die weekroosters kunnen samen op papier.
  const savedPlan = useMemo(() => JSON.parse(saved) as CarePlan, [saved]);
  const printClasses = useMemo(() => {
    const ids = new Set(studentSummaries(school, savedPlan, props.stagePlan, props.today).filter((st) => st.classIds.length === 1).map((st) => st.classIds[0]));
    return school.classes.filter((c) => ids.has(c.id));
  }, [school, savedPlan, props.stagePlan, props.today]);
  const away: CareAway = useMemo(() => new Map([...stagesOf].map(([id, days]) => [id, new Set(days.keys())])), [stagesOf]);
  // De keuzes per begeleiding, één keer per wijziging van het plan (niet bij elke toets in een ander veld).
  const optionsOf = useMemo(
    () =>
      props.canEdit
        ? careOptionsFor(
            school,
            placements,
            plan,
            plan.items.filter((item) => plan.slots.filter((s) => s.itemId === item.id).length < careHours(item)).map((item) => item.id),
            away,
          )
        : new Map<string, CareOption[]>(),
    [props.canEdit, plan, school, placements, away],
  );
  const dirty = JSON.stringify(plan) !== saved;
  // Bij veel begeleidingen: zoeken op initialen en tonen per begeleider of klas.
  const [filter, setFilter] = useState({ query: "", staffId: "", classId: "" });
  const filtering = filter.query.trim() !== "" || filter.staffId !== "" || filter.classId !== "";
  const shownItems = plan.items.filter(
    (i) =>
      (!filter.query.trim() || studentKey(i.label).includes(studentKey(filter.query))) &&
      (!filter.staffId || i.staffId === filter.staffId) &&
      (!filter.classId || i.classIds.includes(filter.classId)),
  );
  const open = [...issues.short.values()].reduce((a, b) => a + b, 0);

  const update = (next: CarePlan) => {
    setPlan(next);
    setMessage(null);
  };
  const add = () => {
    const label = draft.label.trim().slice(0, LABEL_MAX);
    if (!label || !draft.staffId || !draft.classId || plan.items.length >= MAX_ITEMS) return;
    update({ ...plan, items: [...plan.items, { id: newId(), staffId: draft.staffId, label, classIds: [draft.classId], sessions: draft.sessions, avoid: [] }] });
    setDraft({ ...draft, label: "" });
  };
  const [pasted, setPasted] = useState("");
  const [pasteErrors, setPasteErrors] = useState<string[]>([]);
  const importPasted = () => {
    const result = parseCareRows(pasted, school, newId, plan.items);
    const room = Math.max(0, MAX_ITEMS - plan.items.length);
    const items = result.items.slice(0, room);
    const errors = result.items.length > room ? [...result.errors, `Hoogstens ${MAX_ITEMS} begeleidingen: ${result.items.length - room} rijen niet toegevoegd.`] : result.errors;
    setPasteErrors(errors);
    if (items.length > 0) {
      update({ ...plan, items: [...plan.items, ...items] });
      setMessage({ ok: true, text: `${items.length === 1 ? "1 begeleiding" : `${items.length} begeleidingen`} toegevoegd. Vergeet niet te bewaren.` });
    }
    if (errors.length === 0) setPasted("");
  };
  const change = (id: string, patch: Partial<CareItem>) => update({ ...plan, items: plan.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const remove = (id: string) => update({ items: plan.items.filter((i) => i.id !== id), slots: plan.slots.filter((s) => s.itemId !== id) });
  const removeSlot = (slot: CareSlot) => update({ ...plan, slots: plan.slots.filter((s) => s !== slot) });
  const addSlot = (itemId: string, value: string) => {
    // "dag-lesuur", of "dag-lesuur-2" voor twee lesuren na elkaar.
    const [day, period, length] = value.split("-").map(Number);
    if (Number.isNaN(day) || Number.isNaN(period)) return;
    const added = length === 2 ? [period, period + 1] : [period];
    update({ ...plan, slots: [...plan.slots, ...added.map((p) => ({ itemId, day, period: p }))] });
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveCarePlan(organizationId, plan);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setSaved(JSON.stringify(plan));
      setMessage({ ok: true, text: "De begeleiding is bewaard." });
      router.refresh();
    });

  const mine = props.myTeacherId ? careOf(plan, props.myTeacherId) : [];
  // Het weekrooster van een leerling gaat over wat bewaard is.
  const savedIds = useMemo(() => new Set((JSON.parse(saved) as CarePlan).items.map((i) => i.id)), [saved]);
  const weekHref = (itemId: string) => `/scholen/${organizationId}/begeleiding/weekrooster?item=${encodeURIComponent(itemId)}`;
  const myItems = [...new Map(mine.map(({ item }) => [item.id, item])).values()].filter((i) => savedIds.has(i.id));
  const toCalendar = (staffId: string) => {
    const result = careIcs(school, plan, staffId);
    if (!result.ok) setMessage({ ok: false, text: result.error });
    else downloadText(`${fileSlug(`begeleiding ${staffName(staffId)}`)}.ics`, result.ics, "text/calendar;charset=utf-8");
  };
  const staffWithItems = staff.filter((t) => plan.items.some((i) => i.staffId === t.id));

  const exportExcel = async () => {
    const logo = await fetchLogo();
    const bytes = writeWorkbook(careSheets(school, plan, { title: `Begeleiding ${school.name}`, logo: logo && sheetLogo(logo) }, { placements, stages: props.stagePlan ?? null, today: props.today }));
    downloadBlob(`${fileSlug(school.name)}-begeleiding.xlsx`, new Blob([bytes], { type: xlsxMime }));
  };

  return (
    <div data-care>
      <h1 className="text-3xl font-semibold tracking-tight">Begeleiding van leerlingen</h1>
      <p className="mt-2 max-w-prose text-ink-soft print:hidden">
        Een therapeut of begeleider haalt een leerling een lesuur uit de klas, bijvoorbeeld voor kine, logopedie of extra zorg. Roostr
        zoekt uren waarop de begeleider vrij is en de klas een les heeft die de leerling mag missen, verspreid over de week.
      </p>

      {props.myTeacherId && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="my-care" data-my-care={mine.length}>
          <h2 id="my-care" className="text-lg font-semibold">
            Jouw begeleidingen
          </h2>
          {mine.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Je hebt geen begeleidingen.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {mine.map(({ item, slot }) => (
                <li key={`${item.id}-${slot.day}-${slot.period}`}>
                  <span className="font-medium">{slotName(slot)}</span>: {item.label} uit {classesName(item.classIds)}
                </li>
              ))}
            </ul>
          )}
          {myItems.length > 0 && (
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {myItems.map((i) => (
                <Link key={i.id} href={weekHref(i.id)} className="font-medium underline underline-offset-2">
                  Weekrooster {i.label}
                </Link>
              ))}
            </p>
          )}
          {mine.length > 0 && (
            <button type="button" onClick={() => toCalendar(props.myTeacherId!)} className="mt-3 rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Zet in je agenda
            </button>
          )}
        </section>
      )}

      {props.myClass && (
        <MyClassSection
          organizationId={organizationId}
          school={school}
          myClass={props.myClass}
          stagePlan={props.stagePlan}
          today={props.today}
          published={published !== null}
          staffName={staffName}
          classesName={classesName}
          slotName={slotName}
        />
      )}

      {!published ? (
        <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-no-published>
          Er is nog geen gepubliceerd rooster. Begeleiding volgt het gepubliceerde rooster:{" "}
          <Link href={`/scholen/${organizationId}`} className="font-medium underline underline-offset-2">
            publiceer eerst een rooster
          </Link>
          .
        </p>
      ) : (
        seesAll && (
          <>
            {canEdit && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="care-new">
                <h2 id="care-new" className="text-lg font-semibold">
                  Begeleiding toevoegen
                </h2>
                <p className="mt-1 text-sm text-ink-soft">Zet hier alleen initialen of een code voor de leerling, geen naam en geen diagnose. Een groepje uit meerdere klassen? Geef het een naam en voeg daarna de andere klassen toe.</p>
                <form
                  className="mt-3 flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    add();
                  }}
                >
                  <label className="flex flex-col gap-1 text-sm">
                    Leerling of groepje
                    <input
                      aria-label="Leerling of groepje"
                      value={draft.label}
                      maxLength={LABEL_MAX}
                      onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                      placeholder="bv. J.D."
                      list="known-care-students"
                      autoComplete="off"
                      className={`${field} w-36`}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Klas
                    <select aria-label="Klas" value={draft.classId} onChange={(e) => setDraft({ ...draft, classId: e.target.value })} className={field}>
                      {school.classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <StudentSuggestions
                    id="known-care-students"
                    known={known}
                    label={draft.label}
                    classId={draft.classId}
                    className={classesName([draft.classId])}
                    onUse={(label) => setDraft({ ...draft, label })}
                  />
                  <label className="flex flex-col gap-1 text-sm">
                    Begeleider
                    <select aria-label="Begeleider" value={draft.staffId} onChange={(e) => setDraft({ ...draft, staffId: e.target.value })} className={field}>
                      {staff.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                          {t.role && t.role !== "leerkracht" ? ` (${t.role})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Keer per week
                    <input
                      type="number"
                      aria-label="Keer per week"
                      min={1}
                      max={MAX_SESSIONS}
                      value={draft.sessions}
                      onChange={(e) => setDraft({ ...draft, sessions: Math.max(1, Math.min(MAX_SESSIONS, Number(e.target.value) || 1)) })}
                      className={`${field} w-20`}
                    />
                  </label>
                  <button type="submit" disabled={!draft.label.trim()} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
                    Toevoegen
                  </button>
                </form>
                <details className="mt-4 text-sm" data-care-paste>
                  <summary className="cursor-pointer font-medium">Begeleiding plakken uit Excel</summary>
                  <p className="mt-2 text-ink-soft">
                    Kopieer de rijen in Excel en plak ze hieronder, één leerling en begeleider per rij, met alleen initialen of een code. Met een kopregel
                    herkent Roostr de kolommen; zonder kopregel geldt deze volgorde: {careColumns.map((c) => c.name).join(", ")}. Een groepje uit meer
                    klassen: &ldquo;1A en 1B&rdquo;. Vakken die de leerling niet mag missen: &ldquo;Wiskunde en PAV&rdquo;.
                  </p>
                  <textarea aria-label="Geplakte begeleiding" value={pasted} onChange={(e) => setPasted(e.target.value)} rows={5} className={`${field} mt-2 w-full`} />
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={importPasted}
                      disabled={!pasted.trim()}
                      className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-60"
                    >
                      Begeleidingen toevoegen
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadBlob("roostr-begeleiding-invullen.xlsx", new Blob([writeWorkbook(pasteTemplate("Begeleiding", careColumns))], { type: xlsxMime }))
                      }
                      className="font-medium underline underline-offset-2"
                    >
                      Leeg Excel-blad voor begeleiding
                    </button>
                  </div>
                  {pasteErrors.length > 0 && (
                    <ul className="mt-2 flex flex-col gap-1 text-alarm" role="alert" data-care-paste-errors={pasteErrors.length}>
                      {pasteErrors.map((e) => (
                        <li key={e}>{e}</li>
                      ))}
                    </ul>
                  )}
                </details>
              </section>
            )}

            {plan.items.length > 0 && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="care-list">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 id="care-list" className="text-lg font-semibold">
                    Begeleidingen
                  </h2>
                  <p className="text-sm text-ink-soft" data-care-open={open}>
                    {open === 0 ? "Alles is ingepland." : open === 1 ? "Nog 1 uur te plannen." : `Nog ${open} uren te plannen.`}
                  </p>
                </div>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button type="button" onClick={() => update(planCare(school, placements, plan, away))} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
                      Plan alles in
                    </button>
                    {plan.slots.length > 0 && (
                      <button type="button" onClick={() => update({ ...plan, slots: [] })} className="px-1 text-sm font-medium underline underline-offset-2">
                        Alle uren leegmaken
                      </button>
                    )}
                  </div>
                )}
                {plan.items.length > 3 && (
                  <div className="mt-4 flex flex-wrap items-end gap-3 text-sm" data-care-filter>
                    <label className="flex flex-col gap-1">
                      Zoek een leerling
                      <input
                        type="search"
                        value={filter.query}
                        onChange={(e) => setFilter({ ...filter, query: e.target.value })}
                        placeholder="bv. J.D."
                        className={`${field} w-36`}
                        aria-label="Zoek een leerling bij de begeleidingen"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      Begeleider
                      <select value={filter.staffId} onChange={(e) => setFilter({ ...filter, staffId: e.target.value })} className={field} aria-label="Toon de begeleidingen van">
                        <option value="">Alle begeleiders</option>
                        {staff
                          .filter((t) => plan.items.some((i) => i.staffId === t.id))
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      Klas
                      <select value={filter.classId} onChange={(e) => setFilter({ ...filter, classId: e.target.value })} className={field} aria-label="Toon de begeleidingen uit klas">
                        <option value="">Alle klassen</option>
                        {school.classes
                          .filter((c) => plan.items.some((i) => i.classIds.includes(c.id)))
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    {filtering && (
                      <p className="flex items-center gap-3 pb-1.5" data-care-filtered={shownItems.length}>
                        {shownItems.length} van {plan.items.length} begeleidingen
                        <button type="button" onClick={() => setFilter({ query: "", staffId: "", classId: "" })} className="font-medium underline underline-offset-2">
                          Toon alles
                        </button>
                      </p>
                    )}
                  </div>
                )}
                {filtering && shownItems.length === 0 && <p className="mt-4 text-sm text-ink-soft">Geen begeleiding die past bij je zoekopdracht.</p>}
                <ul className="mt-4 flex flex-col divide-y divide-rule">
                  {shownItems.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      plan={plan}
                      school={school}
                      placements={placements}
                      canEdit={canEdit}
                      staffName={staffName}
                      className={classesName}
                      classes={school.classes}
                      slotName={slotName}
                      bad={issues.slots}
                      short={issues.short.get(item.id) ?? 0}
                      onChange={(patch) => change(item.id, patch)}
                      onRemove={() => remove(item.id)}
                      onRemoveSlot={removeSlot}
                      onAddSlot={(value) => addSlot(item.id, value)}
                      weekHref={savedIds.has(item.id) && !(item.until && item.until < props.today) ? weekHref(item.id) : null}
                      isNew={!savedIds.has(item.id)}
                      options={optionsOf.get(item.id)}
                      today={props.today}
                      stages={stagesOf.get(item.id) ?? new Map()}
                      away={away}
                    />
                  ))}
                </ul>
              </section>
            )}

            {canEdit && seesAll && (
              <AwaySection
                plan={plan}
                school={school}
                slotName={slotName}
                className={classesName}
                known={known}
                onChange={(away) => update({ ...plan, ...(away.length > 0 ? { away } : { away: undefined }) })}
              />
            )}

            {students.length > 0 && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="care-students" data-student-list={students.length}>
                <h2 id="care-students" className="text-lg font-semibold">
                  Per leerling
                </h2>
                <p className="mt-1 text-sm text-ink-soft">Begeleiding en stages van elke leerling samen, met het weekrooster om af te drukken voor de leerling of de ouders.</p>
                {printClasses.length > 0 && (
                  <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm" data-class-weeks-links>
                    <span>Alle weekroosters van een klas afdrukken:</span>
                    {printClasses.map((c) => (
                      <Link
                        key={c.id}
                        href={`/scholen/${organizationId}/begeleiding/weekrooster?klas=${encodeURIComponent(c.id)}`}
                        className="font-medium underline underline-offset-2"
                        aria-label={`Alle weekroosters van ${c.name}`}
                      >
                        {c.name}
                      </Link>
                    ))}
                  </p>
                )}
                <ul className="mt-3 flex flex-col divide-y divide-rule text-sm">
                  {students.map((s) => {
                    const savedItem = s.care.find((i) => savedIds.has(i.id));
                    const savedAway = s.away.find((a) => savedPlan.away?.some((x) => x.id === a.id));
                    const href = savedItem
                      ? weekHref(savedItem.id)
                      : s.stages[0]
                        ? `/scholen/${organizationId}/begeleiding/weekrooster?stage=${encodeURIComponent(s.stages[0].id)}`
                        : savedAway && published && seesAll
                          ? `/scholen/${organizationId}/begeleiding/weekrooster?niet=${encodeURIComponent(savedAway.id)}`
                          : null;
                    return (
                      <li key={s.key} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2" data-student={s.label}>
                        <span className="font-medium">
                          {s.label} ({classesName(s.classIds)})
                        </span>
                        <span className="text-ink-soft">
                          {[
                            ...s.care.map((i) => `bij ${staffName(i.staffId)} ${sessionsText(i)}${i.inClass ? " in de klas" : ""}`),
                            ...s.stages.map((p) => `op stage bij ${p.place}, ${stageWhen(p)}`),
                            ...s.away.map((a) => `niet op school: ${awayText(a, school.grid.days)}`),
                          ].join("; ")}
                        </span>
                        {href && (
                          <Link href={href} className="font-medium underline underline-offset-2" aria-label={`Weekrooster van ${s.label} (${classesName(s.classIds)})`}>
                            Weekrooster
                          </Link>
                        )}
                        {(() => {
                          const missed = missedPerWeek(school, placements, s.care, plan.slots);
                          if (missed.length === 0) return null;
                          return (
                            <span className="basis-full text-ink-soft" data-student-missed>
                              Mist per week:{" "}
                              {missed.map((m, k) => (
                                <span key={m.subject}>
                                  {k > 0 && ", "}
                                  <span className={missesMuch(m) ? "rounded bg-warn-bg px-1 text-ink" : ""} data-misses-much={missesMuch(m) ? "" : undefined}>
                                    {missedText(m)}
                                  </span>
                                </span>
                              ))}
                              {missed.some(missesMuch) ? ". Gemarkeerd: de helft of meer van dat vak." : "."}
                            </span>
                          );
                        })()}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {staffWithItems.length > 0 && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:mt-0 print:p-0" aria-labelledby="care-week">
                <h2 id="care-week" className="text-lg font-semibold">
                  Weekoverzicht per begeleider
                </h2>
                {staffWithItems.map((t) => (
                  <div key={t.id} className="mt-4 break-inside-avoid" data-care-week={t.name}>
                    <div className="flex flex-wrap items-baseline gap-3">
                      <h3 className="font-medium">{t.name}</h3>
                      <span className="text-sm text-ink-soft" data-care-load>
                        {careLoadText(careLoad(school, plan, t.id))}
                      </span>
                      {careOf(plan, t.id).length > 0 && (
                        <button type="button" onClick={() => toCalendar(t.id)} className="text-sm underline underline-offset-2 print:hidden" aria-label={`Begeleiding van ${t.name} naar agenda`}>
                          Naar agenda
                        </button>
                      )}
                    </div>
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full min-w-[40rem] table-fixed border-collapse text-left text-sm">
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
                                const here = careOf(plan, t.id).filter(({ slot }) => slot.day === day && slot.period === period);
                                return (
                                  <td key={d} className="py-1.5 pr-3">
                                    {here.map(({ item }) => `${item.label} (${classesName(item.classIds)})`).join(", ")}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
                <p className="mt-6 hidden text-xs print:block">
                  {school.name}, begeleiding volgens het rooster &ldquo;{published.name}&rdquo;.
                </p>
              </section>
            )}

            {!canEdit && plan.items.length === 0 && <p className="mt-6 rounded-xl bg-paper p-6">Er is nog geen begeleiding gepland.</p>}
          </>
        )
      )}

      {/* Niet bewaard: de knop blijft onderaan het scherm staan, ook in een lange lijst. */}
      <div
        className={`mt-6 flex flex-wrap items-center gap-4 print:hidden ${canEdit && dirty ? "sticky bottom-0 z-10 rounded-xl bg-paper px-6 py-3 shadow-[0_-4px_16px_rgba(0,25,94,0.12)]" : ""}`}
        data-care-actions
      >
        {canEdit && published && (
          <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
            {pending ? "Bezig met bewaren…" : "Begeleiding bewaren"}
          </button>
        )}
        {seesAll && plan.slots.length > 0 && published && (
          <button type="button" onClick={() => window.print()} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
            Afdrukken
          </button>
        )}
        {seesAll && plan.items.length > 0 && published && (
          <button type="button" onClick={exportExcel} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
            Naar Excel
          </button>
        )}
        {canEdit && dirty && !pending && <span className="text-sm text-ink-soft">Nog niet bewaard.</span>}
      </div>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm print:hidden ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

function ItemRow(props: {
  item: CareItem;
  plan: CarePlan;
  school: SchoolData;
  placements: Placement[];
  canEdit: boolean;
  staffName: (id: string) => string;
  className: (ids: string[]) => string;
  classes: { id: string; name: string }[];
  slotName: (s: { day: number; period: number }) => string;
  bad: Map<CareSlot, string>;
  short: number;
  onChange: (patch: Partial<CareItem>) => void;
  onRemove: () => void;
  onRemoveSlot: (slot: CareSlot) => void;
  onAddSlot: (value: string) => void;
  weekHref: string | null;
  // Nog niet bewaard: de instellingen staan open.
  isNew: boolean;
  // De uren die nog kunnen (berekend in CarePlanner).
  options?: CareOption[];
  today: string;
  stages: Map<number, StagePlacement>;
  away: CareAway;
}) {
  const { item, plan, school, canEdit } = props;
  const stageList = [...new Set(props.stages.values())];
  const slots = plan.slots.filter((s) => s.itemId === item.id).sort((a, b) => a.day - b.day || a.period - b.period);
  const subjects = subjectsOfClasses(school, item.classIds);
  const options = props.options ?? [];
  const missed = (s: CareSlot) => {
    const ids = new Set(props.placements.filter((p) => p.day === s.day && p.period === s.period).map((p) => p.lesson_id));
    return [...new Set(school.lessons.filter((l) => ids.has(l.id) && l.class_ids.some((c) => item.classIds.includes(c))).map((l) => l.subject))].join(", ");
  };
  const roomName = item.roomId ? (school.rooms.find((r) => r.id === item.roomId)?.name ?? "") : "";
  const ended = !!item.until && item.until < props.today;
  // Wat er ingesteld is, in één regel (ook als de instellingen dicht staan).
  const settingsText = [
    item.classIds.length > 1 ? `Groepje uit ${props.className(item.classIds)}.` : "",
    item.pair ? "Telkens 2 lesuren na elkaar." : "",
    !item.inClass && roomName ? `Lokaal: ${roomName}.` : "",
    !item.inClass && item.avoid.length > 0 ? `Niet tijdens ${item.avoid.join(", ")}.` : "",
    careWhen(item) ? `Loopt ${careWhen(item)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const toggleAvoid = (subject: string) =>
    props.onChange({ avoid: item.avoid.includes(subject) ? item.avoid.filter((s) => s !== subject) : [...item.avoid, subject] });

  return (
    <li className="flex flex-col gap-3 py-4" data-care-item={item.label}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="font-medium">
          {item.label}{" "}
          <span className="font-normal text-ink-soft">
            uit {props.className(item.classIds)}, bij {props.staffName(item.staffId)}
            {item.inClass ? ", in de klas" : roomName ? `, in ${roomName}` : ""}
          </span>
        </p>
        {ended && (
          <span className="rounded-md bg-mist px-2 py-0.5 text-sm" data-care-ended>
            voorbij
          </span>
        )}
        {props.weekHref && (
          <Link href={props.weekHref} className="text-sm font-medium underline underline-offset-2" aria-label={`Weekrooster van ${item.label}`}>
            Weekrooster
          </Link>
        )}
        {canEdit ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="number"
              min={1}
              max={MAX_SESSIONS}
              value={item.sessions}
              aria-label={`Keer per week voor ${item.label}`}
              onChange={(e) => props.onChange({ sessions: Math.max(1, Math.min(MAX_SESSIONS, Number(e.target.value) || 1)) })}
              className={`${field} w-16`}
            />
            keer per week
          </label>
        ) : (
          <span className="text-sm">{sessionsText(item)}</span>
        )}
        {props.short > 0 && (
          <span className="rounded-md bg-warn-bg px-2 py-0.5 text-sm" data-care-short={props.short}>
            {props.short === 1 ? "nog 1 uur te plannen" : `nog ${props.short} uren te plannen`}
          </span>
        )}
        {canEdit && (
          <button type="button" onClick={props.onRemove} className="ml-auto text-sm font-medium underline underline-offset-2" aria-label={`Begeleiding van ${item.label} weghalen`}>
            Weghalen
          </button>
        )}
      </div>

      {canEdit ? (
        <details className="text-sm" open={props.isNew || undefined} data-care-settings>
          <summary className="cursor-pointer">
            <span className="font-medium underline underline-offset-2">Klas, lokaal en vakken</span>
            {settingsText && <span className="text-ink-soft"> {settingsText}</span>}
          </summary>
          <div className="mt-2 flex flex-col gap-3 border-l-2 border-rule pl-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-soft">{item.classIds.length > 1 ? "Groepje uit:" : "Klas:"}</span>
              {item.classIds.map((c) => (
                <span key={c} className="flex items-center gap-1.5 rounded-md bg-mist px-2 py-0.5" data-care-class={props.className([c])}>
                  {props.className([c])}
                  {item.classIds.length > 1 && (
                    <button
                      type="button"
                      onClick={() => props.onChange({ classIds: item.classIds.filter((x) => x !== c) })}
                      aria-label={`${props.className([c])} weghalen bij ${item.label}`}
                      className="font-semibold"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
              {item.classIds.length < MAX_CLASSES && props.classes.some((c) => !item.classIds.includes(c.id)) && (
                <select
                  value=""
                  onChange={(e) => e.target.value && props.onChange({ classIds: [...item.classIds, e.target.value] })}
                  aria-label={`Klas toevoegen bij ${item.label} (groepje)`}
                  className={field}
                >
                  <option value="">Klas toevoegen (groepje)…</option>
                  {props.classes
                    .filter((c) => !item.classIds.includes(c.id))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              )}
              <label className="ml-2 flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={!!item.inClass}
                  onChange={(e) => props.onChange(e.target.checked ? { inClass: true, roomId: undefined, avoid: [] } : { inClass: undefined })}
                  className="size-4 accent-ink"
                  aria-label={`${item.label} krijgt begeleiding in de klas`}
                  data-care-in-class
                />
                In de klas
              </label>
              <label className="ml-2 flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={!!item.pair}
                  onChange={(e) => props.onChange({ pair: e.target.checked ? true : undefined })}
                  className="size-4 accent-ink"
                  aria-label={`${item.label} krijgt telkens twee lesuren na elkaar`}
                  data-care-pair
                />
                Telkens 2 lesuren na elkaar
              </label>
              {school.rooms.length > 0 && !item.inClass && (
                <label className="ml-2 flex items-center gap-2">
                  <span className="text-ink-soft">Lokaal:</span>
                  <select
                    value={item.roomId ?? ""}
                    onChange={(e) => props.onChange({ roomId: e.target.value || undefined })}
                    aria-label={`Lokaal voor ${item.label}`}
                    className={field}
                    data-care-room
                  >
                    <option value="">Geen vast lokaal</option>
                    {[...school.rooms]
                      .sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }))
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm" data-care-period>
              <span className="text-ink-soft">Loopt:</span>
              <label className="flex items-center gap-2">
                van
                <input
                  type="date"
                  value={item.from ?? ""}
                  max={item.until}
                  onChange={(e) => props.onChange({ from: e.target.value || undefined })}
                  className={field}
                  aria-label={`Begeleiding van ${item.label} loopt vanaf`}
                />
              </label>
              <label className="flex items-center gap-2">
                tot en met
                <input
                  type="date"
                  value={item.until ?? ""}
                  min={item.from}
                  onChange={(e) => props.onChange({ until: e.target.value || undefined })}
                  className={field}
                  aria-label={`Begeleiding van ${item.label} loopt tot en met`}
                />
              </label>
              <span className="text-ink-soft">Leeg: het hele schooljaar.</span>
            </div>
            {!item.inClass && subjects.length > 0 && (
              <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <legend className="sr-only">Vakken die {item.label} niet mag missen</legend>
                <span className="text-ink-soft">Niet tijdens:</span>
                {subjects.map((s) => (
                  <label key={s} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={item.avoid.includes(s)} onChange={() => toggleAvoid(s)} className="size-4 accent-ink" aria-label={`${item.label} mist geen ${s}`} />
                    {s}
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        </details>
      ) : (
        settingsText && <p className="text-sm text-ink-soft">{settingsText}</p>
      )}

      {item.inClass && (
        <p className="text-sm text-ink-soft" data-care-in-class-note>
          De begeleider komt tijdens de les in de klas: de leerling mist niets.
        </p>
      )}

      {stageList.length > 0 && (
        <p className="text-sm text-ink-soft" data-care-stage>
          {stageList.map((p) => `Op stage bij ${p.place}, ${stageWhen(p)}.`).join(" ")} Op een stagedag stelt Roostr geen uur voor; een uur dat er al staat,
          valt op de stagedagen weg.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {slots.map((s) => {
          const why = props.bad.get(s);
          const stage = props.stages.get(s.day);
          return (
            <span
              key={`${s.day}-${s.period}`}
              className={`flex items-center gap-2 rounded-md px-2.5 py-1 ${why ? "bg-alarm-bg text-alarm" : stage ? "bg-warn-bg" : "bg-mist"}`}
              data-care-slot={`${s.day}-${s.period}`}
              data-care-slot-stage={!why && stage ? "" : undefined}
              title={why}
            >
              {props.slotName(s)}
              {!why && !stage && missed(s) && <span className="text-ink-soft">({item.inClass ? "tijdens" : "mist"} {missed(s)})</span>}
              {!why && stage && <span>(valt weg tijdens de stage)</span>}
              {why && <span>: {why}</span>}
              {canEdit && (
                <button type="button" onClick={() => props.onRemoveSlot(s)} aria-label={`Uur weghalen: ${props.slotName(s)} voor ${item.label}`} className="font-semibold">
                  ×
                </button>
              )}
            </span>
          );
        })}
        {canEdit && slots.length < careHours(item) && (
          <select value="" onChange={(e) => props.onAddSlot(e.target.value)} aria-label={`Uur toevoegen voor ${item.label}`} className={field} disabled={options.length === 0}>
            <option value="">{options.length === 0 ? "Geen uur meer mogelijk" : "Uur toevoegen…"}</option>
            {options.map((o) => (
              <option key={`${o.day}-${o.period}`} value={o.pair ? `${o.day}-${o.period}-2` : `${o.day}-${o.period}`}>
                {o.pair ? pairName(school, o) : props.slotName(o)}, {item.inClass ? "tijdens" : "mist"} {o.subjects.join(", ")}
                {o.reasons.length > 0 ? ` (${o.reasons.join(", ")})` : ""}
              </option>
            ))}
          </select>
        )}
      </div>
    </li>
  );
}

/** "maandag 7de en 8ste lesuur, vrijdag 8ste lesuur" */
function awayText(a: StudentAway, days: string[]): string {
  const byDay = new Map<number, number[]>();
  for (const s of a.slots) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s.period]);
  return [...byDay]
    .sort((x, y) => x[0] - y[0])
    .map(([day, periods]) => {
      const names = periods.sort((x, y) => x - y).map((p) => ordinal(String(p + 1)));
      const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} en ${names.at(-1)}` : names[0];
      return `${(days[day] ?? "").toLowerCase()} ${list} lesuur`;
    })
    .join(", ");
}

/** Leerlingen die op vaste lesuren niet op school zijn: daar plant Roostr geen begeleiding, en Mijn dag meldt het. */
function AwaySection(props: {
  plan: CarePlan;
  school: SchoolData & { name: string };
  slotName: (s: { day: number; period: number }) => string;
  className: (ids: string[]) => string;
  known: KnownStudent[];
  onChange: (away: StudentAway[]) => void;
}) {
  const { plan, school } = props;
  const list = plan.away ?? [];
  const [label, setLabel] = useState("");
  const [classId, setClassId] = useState(school.classes[0]?.id ?? "");
  const [pasted, setPasted] = useState("");
  const [pasteErrors, setPasteErrors] = useState<string[]>([]);
  const importPasted = () => {
    const result = parseAwayRows(pasted, school, newId, list);
    setPasteErrors(result.errors);
    // De goede rijen komen erbij; wat niet klopt, wordt gemeld en blijft staan om te verbeteren.
    if (JSON.stringify(result.away) !== JSON.stringify(list)) props.onChange(result.away);
    if (result.errors.length === 0) setPasted("");
  };
  const closed = new Set(school.grid.closed.map((s) => `${s.day}-${s.period}`));
  const open = school.grid.days.flatMap((_, day) => school.grid.periods.map((_, period) => ({ day, period })).filter((s) => !closed.has(`${s.day}-${s.period}`)));
  const set = (id: string, patch: Partial<StudentAway>) => props.onChange(list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const addSlots = (a: StudentAway, value: string) => {
    const [d, p] = value.split("-");
    const day = Number(d);
    const wanted = p === "*" ? open.filter((s) => s.day === day) : [{ day, period: Number(p) }];
    const next = [...a.slots, ...wanted.filter((w) => !a.slots.some((s) => s.day === w.day && s.period === w.period))]
      .slice(0, MAX_AWAY_SLOTS)
      .sort((x, y) => x.day - y.day || x.period - y.period);
    set(a.id, { slots: next });
  };
  const add = () => {
    const name = label.trim().slice(0, LABEL_MAX);
    if (!name || !classId) return;
    props.onChange([...list, { id: newId(), label: name, classId, slots: [] }]);
    setLabel("");
  };

  return (
    <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="care-away" data-away-list={list.length}>
      <h2 id="care-away" className="text-lg font-semibold">
        Niet altijd op school
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Leerlingen die op vaste lesuren niet op school zijn, bijvoorbeeld deeltijds, later beginnen of vroeger naar huis met de taxi. Roostr plant dan geen
        begeleiding, het weekrooster van de leerling toont het en de leerkracht ziet het bij Mijn dag. Alleen initialen of een code, geen reden.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          Leerling
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="bv. J.D." maxLength={LABEL_MAX} className={field} list="known-away-students" autoComplete="off" aria-label="Leerling die niet altijd op school is" />
        </label>
        <label className="flex flex-col gap-1">
          Klas
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className={field} aria-label="Klas van de leerling die niet altijd op school is">
            {school.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={add} disabled={!label.trim()} className="rounded-lg bg-ink px-4 py-2 font-medium text-paper disabled:opacity-60">
          Leerling toevoegen
        </button>
        <StudentSuggestions id="known-away-students" known={props.known} label={label} classId={classId} className={props.className([classId])} onUse={setLabel} />
      </div>
      <details className="mt-3 text-sm" data-away-paste>
        <summary className="cursor-pointer font-medium">Plakken uit Excel</summary>
        <p className="mt-2 text-ink-soft">
          Eén rij per leerling en dag. Met een kopregel herkent Roostr de kolommen; zonder kopregel geldt deze volgorde: {awayColumns.map((c) => c.name).join(", ")}.
          Zonder lesuren: de hele dag.
        </p>
        <textarea aria-label="Geplakte leerlingen die niet altijd op school zijn" value={pasted} onChange={(e) => setPasted(e.target.value)} rows={4} className={`${field} mt-2 w-full`} />
        <div className="mt-2 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={importPasted}
            disabled={!pasted.trim()}
            className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] disabled:opacity-60"
          >
            Leerlingen toevoegen
          </button>
          <button
            type="button"
            onClick={() => downloadBlob("roostr-niet-altijd-op-school-invullen.xlsx", new Blob([writeWorkbook(pasteTemplate("Niet altijd op school", awayColumns))], { type: xlsxMime }))}
            className="font-medium underline underline-offset-2"
          >
            Leeg Excel-blad voor niet altijd op school
          </button>
        </div>
        {pasteErrors.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1 text-alarm" role="alert" data-away-paste-errors={pasteErrors.length}>
            {pasteErrors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </details>
      {list.length > 0 && (
        <ul className="mt-4 flex flex-col divide-y divide-rule text-sm">
          {list.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 py-3" data-away={a.label}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">
                  {a.label} <span className="font-normal text-ink-soft">uit {props.className([a.classId])}</span>
                </span>
                {a.slots.length === 0 && <span className="rounded-md bg-warn-bg px-2 py-0.5">nog geen lesuren gekozen</span>}
                <button
                  type="button"
                  onClick={() => props.onChange(list.filter((x) => x.id !== a.id))}
                  className="ml-auto font-medium underline underline-offset-2"
                  aria-label={`${a.label} weghalen bij niet altijd op school`}
                >
                  Weghalen
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {a.slots.map((s) => (
                  <span key={`${s.day}-${s.period}`} className="flex items-center gap-2 rounded-md bg-mist px-2.5 py-1" data-away-slot={`${s.day}-${s.period}`}>
                    {props.slotName(s)}
                    <button
                      type="button"
                      onClick={() => set(a.id, { slots: a.slots.filter((x) => x !== s) })}
                      aria-label={`Lesuur weghalen: ${props.slotName(s)} voor ${a.label}`}
                      className="font-semibold"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {a.slots.length < MAX_AWAY_SLOTS && (
                  <select value="" onChange={(e) => e.target.value && addSlots(a, e.target.value)} aria-label={`Lesuur toevoegen voor ${a.label}`} className={field}>
                    <option value="">Lesuur toevoegen…</option>
                    {school.grid.days.map((d, day) => (
                      <optgroup key={d} label={d}>
                        <option value={`${day}-*`}>{d}, de hele dag</option>
                        {open
                          .filter((s) => s.day === day && !a.slots.some((x) => x.day === s.day && x.period === s.period))
                          .map((s) => (
                            <option key={`${s.day}-${s.period}`} value={`${s.day}-${s.period}`}>
                              {props.slotName(s)}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Maandag 2de en 3de lesuur": twee lesuren na elkaar. */
/** Voor de klastitularis: de leerlingen van de eigen klas met begeleiding, een stage of uren niet op school. */
function MyClassSection(props: {
  organizationId: string;
  school: SchoolData;
  myClass: { classIds: string[]; care: CarePlan };
  stagePlan: StagePlan;
  today: string;
  published: boolean;
  staffName: (id: string) => string;
  classesName: (ids: string[]) => string;
  slotName: (s: { day: number; period: number }) => string;
}) {
  const { organizationId, school, myClass, today } = props;
  const stages = useMemo(() => ({ placements: props.stagePlan.placements.filter((p) => myClass.classIds.includes(p.classId)), visits: [] }), [props.stagePlan, myClass.classIds]);
  const students = useMemo(() => studentSummaries(school, myClass.care, stages, today), [school, myClass.care, stages, today]);
  const several = myClass.classIds.length > 1;
  const base = `/scholen/${organizationId}/begeleiding/weekrooster`;
  const slotsOf = (itemId: string) =>
    myClass.care.slots.filter((s) => s.itemId === itemId).sort((a, b) => a.day - b.day || a.period - b.period);
  return (
    <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="my-class" data-my-class={students.length}>
      <h2 id="my-class" className="text-lg font-semibold">
        Leerlingen van {several ? "jouw klassen" : "jouw klas"} ({props.classesName(myClass.classIds)})
      </h2>
      <p className="mt-1 text-sm text-ink-soft">
        Als klastitularis zie je wanneer leerlingen van je klas begeleiding hebben, op stage zijn of niet op school zijn. Aanpassen doet wie de begeleiding regelt.
      </p>
      {students.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">Geen leerlingen met begeleiding, een stage of uren niet op school.</p>
      ) : (
        <ul className="mt-3 flex flex-col divide-y divide-rule text-sm">
          {students.map((st) => {
            // Het weekrooster toont het rooster van de eerste klas (bij een groepje): alleen als dat een klas van de titularis is.
            const href = !props.published || !myClass.classIds.includes((st.care[0]?.classIds ?? st.classIds)[0])
              ? null
              : st.care[0]
                ? `${base}?item=${encodeURIComponent(st.care[0].id)}`
                : st.stages[0]
                  ? `${base}?stage=${encodeURIComponent(st.stages[0].id)}`
                  : st.away[0]
                    ? `${base}?niet=${encodeURIComponent(st.away[0].id)}`
                    : null;
            return (
              <li key={st.key} className="flex flex-col gap-1 py-2" data-class-student={st.label}>
                <span className="flex flex-wrap items-baseline gap-x-4">
                  <span className="font-medium">
                    {st.label} ({props.classesName(st.classIds)})
                  </span>
                  {href && (
                    <Link href={href} className="font-medium underline underline-offset-2" aria-label={`Weekrooster van ${st.label} (${props.classesName(st.classIds)})`}>
                      Weekrooster
                    </Link>
                  )}
                </span>
                <ul className="text-ink-soft">
                  {st.care.map((i) => {
                    const slots = slotsOf(i.id);
                    const when = careWhen(i);
                    return (
                      <li key={i.id} data-class-care>
                        Bij {props.staffName(i.staffId)}
                        {i.inClass ? " in de klas" : ""}: {slots.length > 0 ? slots.map((sl) => props.slotName(sl).toLowerCase()).join(", ") : "nog geen vaste uren"}
                        {when ? `, ${when}` : ""}.
                      </li>
                    );
                  })}
                  {st.stages.map((p) => (
                    <li key={p.id} data-class-stage>
                      Op stage bij {p.place}
                      {p.town ? ` in ${p.town}` : ""}, {stageWhen(p)}.
                    </li>
                  ))}
                  {st.away.map((a) => (
                    <li key={a.id} data-class-away>
                      Niet op school: {awayText(a, school.grid.days)}.
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
      {props.published && students.some((st) => st.classIds.length === 1) && (
        <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm" data-my-class-weeks>
          <span>Alle weekroosters afdrukken:</span>
          {myClass.classIds
            .filter((c) => students.some((st) => st.classIds.length === 1 && st.classIds[0] === c))
            .map((c) => (
              <Link key={c} href={`${base}?klas=${encodeURIComponent(c)}`} className="font-medium underline underline-offset-2" aria-label={`Alle weekroosters van ${props.classesName([c])}`}>
                {props.classesName([c])}
              </Link>
            ))}
        </p>
      )}
    </section>
  );
}

function pairName(school: Pick<SchoolData, "grid">, o: { day: number; period: number }): string {
  return `${school.grid.days[o.day]} ${ordinal(String(o.period + 1))} en ${ordinal(String(o.period + 2))} lesuur`;
}
