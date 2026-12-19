"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveStagePlan } from "@/app/scholen/stage-actions";
import type { ActivityPlan } from "@/lib/activities";
import { stageSheets } from "@/lib/daily-sheets";
import { pasteTemplate } from "@/lib/paste-template";
import { parseStageRows, stageColumns } from "@/lib/stage-import";
import { downloadBlob, fetchLogo, fileSlug } from "@/lib/export";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";
import { longDate, weekdayNames } from "@/lib/holidays";
import type { SchoolData } from "@/lib/school-schema";
import { knownStudents, studentKey, type KnownStudent } from "@/lib/students";
import { StudentSuggestions } from "./StudentSuggestions";
import {
  LABEL_MAX,
  MAX_LENGTH,
  MAX_PLACEMENTS,
  MAX_VISITS,
  PLACE_MAX,
  TOWN_MAX,
  planVisits,
  sortedVisits,
  stageDates,
  stageIssues,
  stageWhen,
  visitHours,
  visitOptions,
  type AbsencesByDate,
  type ScheduleLike,
  type StagePlacement,
  type StagePlan,
  type StageVisit,
} from "@/lib/stages";

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  schedules: ScheduleLike[];
  activities: ActivityPlan;
  absences: AbsencesByDate;
  published: { name: string } | null;
  initial: StagePlan;
  canEdit: boolean;
  // Beheerder, roostermaker en directie zien alle stages; de anderen alleen wat ze zelf begeleiden of bezoeken, en de klastitularis die van de eigen klas.
  seesAll: boolean;
  myTeacherId: string | null;
  // De klassen waarvan dit personeelslid klastitularis is (wie niet alles ziet).
  myClassIds?: string[];
  today: string;
  // De leerlingen die Begeleiding al kent (alleen voor wie alles ziet): suggesties bij het invullen.
  careStudents?: KnownStudent[];
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
const outline = "rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]";
const newId = () => `s${Math.random().toString(36).slice(2, 10)}`;

type Draft = Omit<StagePlacement, "id"> & { id: string | null };

export function StagePlanner(props: Props) {
  const { organizationId, school, published, canEdit, seesAll, today } = props;
  const router = useRouter();
  const [plan, setPlan] = useState<StagePlan>(props.initial);
  const [saved, setSaved] = useState(() => JSON.stringify(props.initial));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useMemo(() => ({ schedules: props.schedules, activities: props.activities, absences: props.absences }), [props.schedules, props.activities, props.absences]);
  const days = school.grid.days.length;
  const known = useMemo(() => knownStudents(null, plan, props.careStudents ?? []), [plan, props.careStudents]);
  const blank = (): Draft => ({ id: null, label: "", classId: school.classes[0]?.id ?? "", place: "", town: "", start: today, end: today, weekdays: [], mentorId: null, visits: 2, length: 2 });
  const [draft, setDraft] = useState<Draft>(blank);
  const [pasted, setPasted] = useState("");
  const [pasteErrors, setPasteErrors] = useState<string[]>([]);

  const teacherName = (id: string | null) => school.teachers.find((t) => t.id === id)?.name ?? "nog niet gekozen";
  const className = (id: string) => school.classes.find((c) => c.id === id)?.name ?? "?";
  const teachers = useMemo(() => [...school.teachers].sort((a, b) => a.name.localeCompare(b.name, "nl")), [school.teachers]);
  const issues = useMemo(() => stageIssues(school, input, plan), [school, input, plan]);
  // De mogelijke bezoeken per stage, één keer per wijziging van het plan (niet bij elke toets in een ander veld).
  const optionsOf = useMemo(
    () =>
      new Map(
        canEdit
          ? plan.placements.filter((p) => p.mentorId && (issues.short.get(p.id) ?? 0) > 0).map((p) => [p.id, visitOptions(school, input, plan, p.id, today).slice(0, 12)] as const)
          : [],
      ),
    [canEdit, plan, issues, school, input, today],
  );
  const dirty = JSON.stringify(plan) !== saved;
  // Bij veel stages: zoeken op leerling of stageplaats, tonen per begeleider of klas, voorbije stages verbergen.
  const [filter, setFilter] = useState({ query: "", mentorId: "", classId: "", past: false });
  const pastCount = plan.placements.filter((p) => p.end < today).length;
  const filtering = filter.query.trim() !== "" || filter.mentorId !== "" || filter.classId !== "";
  const shownPlacements = plan.placements.filter(
    (p) =>
      (filter.past || p.end >= today) &&
      (!filter.query.trim() || studentKey(p.label).includes(studentKey(filter.query)) || p.place.toLowerCase().includes(filter.query.trim().toLowerCase())) &&
      (!filter.mentorId || p.mentorId === filter.mentorId) &&
      (!filter.classId || p.classId === filter.classId),
  );
  // Hoeveel stagedagen met school (zonder vakanties), en hoeveel daarvan nog komen.
  const dayCount = (p: StagePlacement) => {
    const dates = stageDates(school, p);
    const left = dates.filter((d) => d >= today).length;
    const total = dates.length === 1 ? "1 stagedag" : `${dates.length} stagedagen`;
    return left === dates.length || left === 0 ? total : `${total}, nog ${left}`;
  };
  // Het weekrooster van een leerling gaat over wat bewaard is.
  const savedIds = useMemo(() => new Set((JSON.parse(saved) as StagePlan).placements.map((p) => p.id)), [saved]);
  const open = [...issues.short.values()].reduce((a, b) => a + b, 0);

  const update = (next: StagePlan) => {
    setPlan(next);
    setMessage(null);
  };
  const draftError =
    !draft.label.trim() ? null : !draft.place.trim() ? "Geef de stageplaats." : draft.end < draft.start ? "De stage eindigt voor ze begint." : stageDates(school, draft).length === 0 ? "Op die dagen is er geen school." : null;
  const submit = () => {
    const label = draft.label.trim().slice(0, LABEL_MAX);
    if (!label || draftError || !draft.classId) return;
    const placement: StagePlacement = { ...draft, id: draft.id ?? newId(), label, place: draft.place.trim().slice(0, PLACE_MAX), town: draft.town.trim().slice(0, TOWN_MAX) };
    if (draft.id) {
      // Een andere begeleider: de bezoeken die al staan, gaan mee naar de nieuwe begeleider.
      update({
        placements: plan.placements.map((p) => (p.id === draft.id ? placement : p)),
        visits: plan.visits.map((v) => (v.placementId === draft.id && placement.mentorId ? { ...v, teacherId: placement.mentorId } : v)),
      });
    } else {
      if (plan.placements.length >= MAX_PLACEMENTS) return;
      update({ ...plan, placements: [...plan.placements, placement] });
    }
    setDraft({ ...blank(), classId: draft.classId, place: "", start: draft.start, end: draft.end, weekdays: draft.weekdays, mentorId: draft.mentorId });
  };
  const importPasted = () => {
    const room = MAX_PLACEMENTS - plan.placements.length;
    const { placements, errors } = parseStageRows(pasted, school, newId);
    const added = placements.slice(0, Math.max(0, room));
    if (placements.length > added.length) errors.push(`Hoogstens ${MAX_PLACEMENTS} stages: ${placements.length - added.length} niet toegevoegd.`);
    setPasteErrors(errors);
    if (added.length === 0) return;
    update({ ...plan, placements: [...plan.placements, ...added] });
    setPasted("");
    setMessage({ ok: true, text: added.length === 1 ? "1 stage toegevoegd. Kijk ze na en bewaar." : `${added.length} stages toegevoegd. Kijk ze na en bewaar.` });
  };
  const remove = (id: string) => update({ placements: plan.placements.filter((p) => p.id !== id), visits: plan.visits.filter((v) => v.placementId !== id) });
  const removeVisit = (id: string) => update({ ...plan, visits: plan.visits.filter((v) => v.id !== id) });
  const addVisit = (placement: StagePlacement, value: string) => {
    const [date, from, to] = value.split("|");
    if (!date || !placement.mentorId) return;
    update({ ...plan, visits: [...plan.visits, { id: newId(), placementId: placement.id, date, from: Number(from), to: Number(to), teacherId: placement.mentorId }] });
  };
  const suggest = () => {
    const next = planVisits(school, input, plan, today, newId);
    const added = next.visits.filter((v) => !plan.visits.some((x) => x.id === v.id)).length;
    update(next);
    setMessage({ ok: true, text: added === 0 ? "Geen bezoeken bijgezet." : added === 1 ? "1 bezoek voorgesteld. Kijk het na en bewaar." : `${added} bezoeken voorgesteld. Kijk ze na en bewaar.` });
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveStagePlan(organizationId, plan);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setSaved(JSON.stringify(plan));
      setMessage({ ok: true, text: "De stages zijn bewaard." });
      router.refresh();
    });

  const downloadTemplate = () =>
    downloadBlob("roostr-stages-invullen.xlsx", new Blob([writeWorkbook(pasteTemplate("Stages", stageColumns))], { type: xlsxMime }));
  const exportExcel = async () => {
    const logo = await fetchLogo();
    const bytes = writeWorkbook(stageSheets(school, plan, { title: `Stages ${school.name}`, logo: logo && sheetLogo(logo) }));
    downloadBlob(`${fileSlug(school.name)}-stages.xlsx`, new Blob([bytes], { type: xlsxMime }));
  };
  const placementOf = (v: StageVisit) => plan.placements.find((p) => p.id === v.placementId);
  const mine = props.myTeacherId ? sortedVisits(plan.visits.filter((v) => v.teacherId === props.myTeacherId && v.date >= today)) : [];
  const upcoming = sortedVisits(plan.visits.filter((v) => v.date >= today));

  return (
    <div data-stages>
      <h1 className="text-3xl font-semibold tracking-tight">Stages</h1>
      <p className="mt-2 max-w-prose text-ink-soft print:hidden">
        Leerlingen die stage lopen, met de stageplaats en wie hen begeleidt. Roostr zoekt dagen waarop de stagebegeleider lang genoeg vrij is om op
        bezoek te gaan, spreidt de bezoeken over de stage en zet bezoeken in dezelfde gemeente op dezelfde dag na elkaar.
      </p>

      {props.myTeacherId && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="my-visits" data-my-visits={mine.length}>
          <h2 id="my-visits" className="text-lg font-semibold">
            Jouw stagebezoeken
          </h2>
          {mine.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Je hebt geen stagebezoeken gepland.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {mine.map((v) => {
                const p = placementOf(v);
                return (
                  <li key={v.id}>
                    <span className="font-medium">
                      {longDate(v.date)}, {visitHours(v)}
                    </span>
                    : {p?.label} ({p && className(p.classId)}) bij {p?.place}
                    {p?.town ? `, ${p.town}` : ""}
                  </li>
                );
              })}
            </ul>
          )}
          {mine.length > 0 && <p className="mt-2 text-sm text-ink-soft">Ze staan ook bij Mijn dag en in je agenda-abonnement.</p>}
        </section>
      )}

      {!seesAll && plan.placements.length > 0 && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="my-stages" data-my-stages={plan.placements.length}>
          <h2 id="my-stages" className="text-lg font-semibold">
            Jouw stages
          </h2>
          <p className="mt-1 text-sm text-ink-soft">De stages die je begeleidt of bezoekt, en als klastitularis die van de leerlingen van je klas. Aanpassen doet wie de stages regelt.</p>
          <ul className="mt-3 flex flex-col divide-y divide-rule text-sm">
            {[...plan.placements]
              .sort((a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label, "nl"))
              .map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2" data-my-stage={p.label}>
                  <span className="font-medium">
                    {p.label} ({className(p.classId)}) bij {p.place}
                    {p.town ? `, ${p.town}` : ""}
                  </span>
                  <span className="text-ink-soft">
                    {stageWhen(p)}
                    {p.end < today ? " (voorbij)" : ""}. {p.mentorId === props.myTeacherId ? "Jij begeleidt." : `Begeleider: ${teacherName(p.mentorId)}.`}
                  </span>
                  {published && p.end >= today && (p.mentorId === props.myTeacherId || props.myClassIds?.includes(p.classId)) && (
                    <Link
                      href={`/scholen/${organizationId}/begeleiding/weekrooster?stage=${encodeURIComponent(p.id)}`}
                      className="font-medium underline underline-offset-2"
                      aria-label={`Weekrooster van ${p.label} (${className(p.classId)})`}
                    >
                      Weekrooster
                    </Link>
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}

      {!published ? (
        <p className="mt-6 max-w-prose rounded-xl bg-paper p-6" data-no-published>
          Er is nog geen gepubliceerd rooster. Stagebezoeken volgen het rooster:{" "}
          <Link href={`/scholen/${organizationId}`} className="font-medium underline underline-offset-2">
            publiceer eerst een rooster
          </Link>
          .
        </p>
      ) : (
        seesAll && (
          <>
            {canEdit && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="stage-new">
                <h2 id="stage-new" className="text-lg font-semibold">
                  {draft.id ? `Stage van ${draft.label || "…"} wijzigen` : "Stage toevoegen"}
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  Zet alleen initialen of een code voor de leerling. Van de stageplaats volstaan de naam en de gemeente: geen adres, geen contactpersoon.
                </p>
                <form
                  className="mt-3 flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit();
                  }}
                >
                  <label className="flex flex-col gap-1 text-sm">
                    Leerling
                    <input
                      value={draft.label}
                      maxLength={LABEL_MAX}
                      onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                      placeholder="bv. L.V."
                      list="known-stage-students"
                      autoComplete="off"
                      className={`${field} w-28`}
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
                    id="known-stage-students"
                    known={known}
                    label={draft.label}
                    classId={draft.classId}
                    className={school.classes.find((c) => c.id === draft.classId)?.name}
                    onUse={(label) => setDraft({ ...draft, label })}
                  />
                  <label className="flex flex-col gap-1 text-sm">
                    Stageplaats
                    <input value={draft.place} maxLength={PLACE_MAX} onChange={(e) => setDraft({ ...draft, place: e.target.value })} placeholder="bv. Bakkerij Smet" className={`${field} w-48`} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Gemeente
                    <input value={draft.town} maxLength={TOWN_MAX} onChange={(e) => setDraft({ ...draft, town: e.target.value })} className={`${field} w-32`} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Van
                    <input type="date" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value, end: draft.end < e.target.value ? e.target.value : draft.end })} className={field} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Tot en met
                    <input type="date" value={draft.end} min={draft.start} onChange={(e) => setDraft({ ...draft, end: e.target.value })} className={field} />
                  </label>
                  <fieldset className="flex flex-col gap-1 text-sm">
                    <legend className="mb-1">Stagedagen (niets aangevinkt: elke lesdag)</legend>
                    <div className="flex flex-wrap gap-3">
                      {weekdayNames.slice(0, days).map((name, d) => (
                        <label key={name} className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={draft.weekdays.includes(d)}
                            onChange={(e) => setDraft({ ...draft, weekdays: e.target.checked ? [...draft.weekdays, d].sort() : draft.weekdays.filter((x) => x !== d) })}
                          />
                          {name}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="flex flex-col gap-1 text-sm">
                    Stagebegeleider
                    <select aria-label="Stagebegeleider" value={draft.mentorId ?? ""} onChange={(e) => setDraft({ ...draft, mentorId: e.target.value || null })} className={field}>
                      <option value="">Nog niet gekozen</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Bezoeken
                    <input
                      type="number"
                      min={0}
                      max={MAX_VISITS}
                      value={draft.visits}
                      onChange={(e) => setDraft({ ...draft, visits: Math.max(0, Math.min(MAX_VISITS, Number(e.target.value) || 0)) })}
                      className={`${field} w-20`}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Lesuren per bezoek
                    <input
                      type="number"
                      min={1}
                      max={MAX_LENGTH}
                      value={draft.length}
                      onChange={(e) => setDraft({ ...draft, length: Math.max(1, Math.min(MAX_LENGTH, Number(e.target.value) || 1)) })}
                      className={`${field} w-20`}
                    />
                  </label>
                  <button type="submit" disabled={!draft.label.trim() || !!draftError} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
                    {draft.id ? "Wijziging toepassen" : "Toevoegen"}
                  </button>
                  {draft.id && (
                    <button type="button" onClick={() => setDraft(blank())} className="px-1 py-2 text-sm font-medium underline underline-offset-2">
                      Annuleren
                    </button>
                  )}
                </form>
                {draftError && (
                  <p className="mt-2 text-sm text-alarm" role="alert">
                    {draftError}
                  </p>
                )}
                <details className="mt-4 text-sm" data-stage-paste>
                  <summary className="cursor-pointer font-medium">Stages plakken uit Excel</summary>
                  <p className="mt-2 text-ink-soft">
                    Kopieer de rijen in Excel en plak ze hieronder, één leerling per rij. Met een kopregel herkent Roostr de kolommen; zonder kopregel
                    geldt deze volgorde: {stageColumns.map((c) => c.name).join(", ")}. Datums zoals 11/01/2027, stagedagen zoals &ldquo;di en do&rdquo;
                    (leeg: elke lesdag), de begeleider met naam of code.
                  </p>
                  <textarea
                    aria-label="Geplakte stages"
                    value={pasted}
                    onChange={(e) => setPasted(e.target.value)}
                    rows={5}
                    className={`${field} mt-2 w-full`}
                  />
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button type="button" onClick={importPasted} disabled={!pasted.trim()} className={`${outline} disabled:opacity-60`}>
                      Stages toevoegen
                    </button>
                    <button type="button" onClick={downloadTemplate} className="font-medium underline underline-offset-2">
                      Leeg Excel-blad voor stages
                    </button>
                  </div>
                  {pasteErrors.length > 0 && (
                    <ul className="mt-2 flex flex-col gap-1 text-alarm" role="alert" data-stage-paste-errors={pasteErrors.length}>
                      {pasteErrors.map((e) => (
                        <li key={e}>{e}</li>
                      ))}
                    </ul>
                  )}
                </details>
              </section>
            )}

            {plan.placements.length > 0 && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="stage-list">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 id="stage-list" className="text-lg font-semibold">
                    Leerlingen op stage
                  </h2>
                  <p className="text-sm text-ink-soft" data-stage-open={open}>
                    {open === 0 ? "Alle bezoeken staan gepland." : open === 1 ? "Nog 1 bezoek te plannen." : `Nog ${open} bezoeken te plannen.`}
                  </p>
                </div>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button type="button" onClick={suggest} className={outline}>
                      Stel bezoeken voor
                    </button>
                  </div>
                )}
                {(plan.placements.length > 3 || pastCount > 0) && (
                  <div className="mt-4 flex flex-wrap items-end gap-3 text-sm" data-stage-filter>
                    {plan.placements.length > 3 && (
                      <>
                        <label className="flex flex-col gap-1">
                          Zoek
                          <input
                            type="search"
                            value={filter.query}
                            onChange={(e) => setFilter({ ...filter, query: e.target.value })}
                            placeholder="leerling of stageplaats"
                            className={`${field} w-44`}
                            aria-label="Zoek een leerling of stageplaats bij de stages"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          Stagebegeleider
                          <select value={filter.mentorId} onChange={(e) => setFilter({ ...filter, mentorId: e.target.value })} className={field} aria-label="Toon de stages begeleid door">
                            <option value="">Alle begeleiders</option>
                            {teachers
                              .filter((t) => plan.placements.some((p) => p.mentorId === t.id))
                              .map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1">
                          Klas
                          <select value={filter.classId} onChange={(e) => setFilter({ ...filter, classId: e.target.value })} className={field} aria-label="Toon de stages uit klas">
                            <option value="">Alle klassen</option>
                            {school.classes
                              .filter((c) => plan.placements.some((p) => p.classId === c.id))
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                          </select>
                        </label>
                      </>
                    )}
                    {pastCount > 0 && (
                      <label className="flex items-center gap-2 pb-1.5">
                        <input type="checkbox" checked={filter.past} onChange={(e) => setFilter({ ...filter, past: e.target.checked })} className="size-4 accent-ink" data-stage-past />
                        Ook voorbije stages ({pastCount})
                      </label>
                    )}
                    {filtering && (
                      <p className="flex items-center gap-3 pb-1.5" data-stage-filtered={shownPlacements.length}>
                        {shownPlacements.length} van {plan.placements.length} stages
                        <button type="button" onClick={() => setFilter({ ...filter, query: "", mentorId: "", classId: "" })} className="font-medium underline underline-offset-2">
                          Toon alles
                        </button>
                      </p>
                    )}
                  </div>
                )}
                {shownPlacements.length === 0 && <p className="mt-4 text-sm text-ink-soft">Geen stage die past bij je keuze.</p>}
                <ul className="mt-4 flex flex-col divide-y divide-rule">
                  {[...shownPlacements]
                    .sort((a, b) => a.start.localeCompare(b.start) || a.label.localeCompare(b.label, "nl"))
                    .map((p) => {
                      const visits = sortedVisits(plan.visits.filter((v) => v.placementId === p.id));
                      const short = issues.short.get(p.id) ?? 0;
                      const options = optionsOf.get(p.id) ?? [];
                      return (
                        <li key={p.id} className="py-4" data-stage={p.label}>
                          <div className="flex flex-wrap items-baseline justify-between gap-3">
                            <p>
                              <span className="font-medium">
                                {p.label} ({className(p.classId)})
                              </span>{" "}
                              bij {p.place}
                              {p.town ? `, ${p.town}` : ""}
                            </p>
                            <div className="flex gap-3 text-sm">
                              {published && savedIds.has(p.id) && (
                                <Link
                                  href={`/scholen/${organizationId}/begeleiding/weekrooster?stage=${encodeURIComponent(p.id)}`}
                                  className="font-medium underline underline-offset-2"
                                  aria-label={`Weekrooster van ${p.label}`}
                                >
                                  Weekrooster
                                </Link>
                              )}
                              {canEdit && (
                                <>
                                <button type="button" onClick={() => setDraft({ ...p })} className="font-medium underline underline-offset-2" aria-label={`Stage van ${p.label} wijzigen`}>
                                  Wijzigen
                                </button>
                                <button type="button" onClick={() => remove(p.id)} className="font-medium underline underline-offset-2" aria-label={`Stage van ${p.label} verwijderen`}>
                                  Verwijderen
                                </button>
                                </>
                              )}
                            </div>
                          </div>
                          <p className="mt-1 text-sm text-ink-soft">
                            {stageWhen(p)} ({dayCount(p)}). Begeleider: {teacherName(p.mentorId)}. {visits.length} van {p.visits} {p.visits === 1 ? "bezoek" : "bezoeken"} gepland.
                          </p>
                          {visits.length > 0 && (
                            <ul className="mt-2 flex flex-col gap-1 text-sm">
                              {visits.map((v) => {
                                const why = issues.visits.get(v.id);
                                return (
                                  <li key={v.id} className="flex flex-wrap items-baseline gap-x-3" data-visit={v.date}>
                                    <span>
                                      {longDate(v.date)}, {visitHours(v)}
                                      {v.teacherId !== p.mentorId ? ` (${teacherName(v.teacherId)})` : ""}
                                    </span>
                                    {why && (
                                      <span className="text-alarm" data-visit-problem>
                                        {why}
                                      </span>
                                    )}
                                    {canEdit && (
                                      <button type="button" onClick={() => removeVisit(v.id)} className="underline underline-offset-2" aria-label={`Bezoek van ${longDate(v.date)} weghalen`}>
                                        Weghalen
                                      </button>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                          {canEdit && !p.mentorId && p.visits > 0 && <p className="mt-2 text-sm text-ink-soft">Kies een stagebegeleider om bezoeken te plannen.</p>}
                          {options.length > 0 && (
                            <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                              Bezoek toevoegen
                              <select value="" onChange={(e) => addVisit(p, e.target.value)} className={field} aria-label={`Bezoek toevoegen voor ${p.label}`}>
                                <option value="">Kies een moment</option>
                                {options.map((o) => (
                                  <option key={`${o.date}|${o.from}`} value={`${o.date}|${o.from}|${o.to}`}>
                                    {longDate(o.date)}, {visitHours(o)}
                                    {o.reasons.length ? ` (${o.reasons.join(", ")})` : ""}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {canEdit && p.mentorId && short > 0 && options.length === 0 && (
                            <p className="mt-2 text-sm text-alarm">Op geen enkele stagedag vanaf vandaag is {teacherName(p.mentorId)} lang genoeg vrij.</p>
                          )}
                        </li>
                      );
                    })}
                </ul>
              </section>
            )}

            {upcoming.length > 0 && (
              <section className="mt-6 rounded-xl bg-paper p-6 print:mt-0 print:p-0" aria-labelledby="stage-visits">
                <h2 id="stage-visits" className="text-lg font-semibold">
                  Komende stagebezoeken
                </h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[40rem] border-collapse text-left text-sm" data-visit-table>
                    <thead>
                      <tr className="border-b border-rule text-ink-soft">
                        <th className="py-1.5 pr-3 font-medium">Datum</th>
                        <th className="py-1.5 pr-3 font-medium">Lesuren</th>
                        <th className="py-1.5 pr-3 font-medium">Begeleider</th>
                        <th className="py-1.5 pr-3 font-medium">Leerling</th>
                        <th className="py-1.5 pr-3 font-medium">Stageplaats</th>
                      </tr>
                    </thead>
                    <tbody>
                      {upcoming.map((v) => {
                        const p = placementOf(v);
                        return (
                          <tr key={v.id} className="border-b border-rule">
                            <td className="py-1.5 pr-3">{longDate(v.date)}</td>
                            <td className="py-1.5 pr-3">{visitHours(v)}</td>
                            <td className="py-1.5 pr-3">{teacherName(v.teacherId)}</td>
                            <td className="py-1.5 pr-3">
                              {p?.label} ({p && className(p.classId)})
                            </td>
                            <td className="py-1.5 pr-3">
                              {p?.place}
                              {p?.town ? `, ${p.town}` : ""}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="mt-6 hidden text-xs print:block">
                  {school.name}, stagebezoeken volgens het rooster &ldquo;{published.name}&rdquo;.
                </p>
              </section>
            )}

            {!canEdit && plan.placements.length === 0 && <p className="mt-6 rounded-xl bg-paper p-6">Er zijn nog geen stages.</p>}
          </>
        )
      )}

      {/* Niet bewaard: de knop blijft onderaan het scherm staan, ook in een lange lijst. */}
      <div
        className={`mt-6 flex flex-wrap items-center gap-4 print:hidden ${canEdit && dirty ? "sticky bottom-0 z-10 rounded-xl bg-paper px-6 py-3 shadow-[0_-4px_16px_rgba(0,25,94,0.12)]" : ""}`}
        data-stage-actions
      >
        {canEdit && published && (
          <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
            {pending ? "Bezig met bewaren…" : "Stages bewaren"}
          </button>
        )}
        {seesAll && upcoming.length > 0 && published && (
          <button type="button" onClick={() => window.print()} className={outline}>
            Afdrukken
          </button>
        )}
        {seesAll && plan.placements.length > 0 && published && (
          <button type="button" onClick={exportExcel} className={outline}>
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
