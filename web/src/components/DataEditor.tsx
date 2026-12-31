"use client";

import { memo, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { downloadBlob, fetchLogo } from "@/lib/export";
import { withHelp } from "@/lib/template";
import type { ImportKind } from "@/lib/import";
import {
  availabilityOf,
  blankClass,
  blankLesson,
  blankRoom,
  blankTeacher,
  classOpenSlots,
  cycleAvailability,
  lessonsUsing,
  removeClass,
  removeRoom,
  removeTeacher,
  transferLessons,
  clearSchoolData,
  roomsForClasses,
  roomTypeLabels,
  roomTypes,
  sameSlot,
  setDays,
  staffRoleLabels,
  setPeriods,
  cycleClassSlot,
  toggleRoomSlot,
  toggleClosed,
} from "@/lib/school-edit";
import type { SchoolData } from "@/lib/school-schema";
import { blockSize, blockSizes, maxBlocks } from "@/lib/blocks";
import { campusesOf, usesCampuses } from "@/lib/campuses";
import { classesOf, describePeriod, flemishHolidays, holidaysOf, isHolidayWeek, mergeHolidays, partOf, schoolYearStart, scopeLabel, weekdayNames, weekdaysLabel, weekdaysOf } from "@/lib/holidays";
import { busiestWeekHours, mondayOf, usesWeeks, weekOfDate } from "@/lib/weeks";
import { aboutSheet, schoolSheets, sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";
import type { DayPart, Holiday, Issue, Lesson, Room, SchoolClass, Slot, StaffRole, Teacher } from "@/lib/types";
import { sameSubject } from "@/lib/lesson-table";
import { lunchPeriods, toggleLunchPeriod } from "@/lib/lunch";
import { momentOptions } from "@/lib/moments";
import { teacherCodes } from "@/lib/untis-export";
import { ImportDialog } from "./ImportDialog";
import { LessonTable, QuickAdd } from "./LessonTable";
import { WeightSettings } from "./WeightSettings";
import { OptionBlocksDialog } from "./OptionBlocksDialog";
import { WorkbookDialog } from "./WorkbookDialog";
import { SlotGrid, SlotLegend } from "./SlotGrid";
import { AvailabilityOverview } from "./AvailabilityOverview";
import { Modal } from "./Modal";

/** Past de gegevens aan via een functie, zodat rijen stabiel blijven en niet onnodig hertekenen. */
export type Update = (fn: (data: SchoolData) => SchoolData) => void;

type Section = "lesopdrachten" | "leerkrachten" | "klassen" | "lokalen" | "dagindeling" | "voorkeuren";

const sectionLabels: Record<Section, string> = {
  lesopdrachten: "Lesopdrachten",
  leerkrachten: "Leerkrachten",
  klassen: "Klassen",
  lokalen: "Lokalen",
  dagindeling: "Dagindeling",
  voorkeuren: "Voorkeuren",
};

const cell =
  "w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 outline-none hover:border-rule focus:border-ink focus:bg-paper";
const num = `${cell} text-right`;

const toNumber = (raw: string, fallback: number) => {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const toOptional = (raw: string) => {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Een rij om meteen te tonen, bv. de leerkracht uit een botsende regel. `open`: toon ook de beschikbaarheid. */
export type DataFocus = { section: "lesopdrachten" | "leerkrachten" | "klassen" | "lokalen"; id: string; open?: boolean };

export function DataEditor({ data, update, issues, focus }: { data: SchoolData; update: Update; issues: Issue[] | null; focus?: DataFocus | null }) {
  const [section, setSection] = useState<Section>(focus?.section ?? "lesopdrachten");
  // De gevraagde rij in beeld brengen en even laten oplichten.
  useEffect(() => {
    if (!focus) return;
    const row = document.querySelector(`[data-row="${CSS.escape(focus.id)}"]`);
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.setAttribute("data-highlight", "");
    const timer = setTimeout(() => row.removeAttribute("data-highlight"), 6000);
    return () => {
      clearTimeout(timer);
      row.removeAttribute("data-highlight");
    };
  }, [focus]);
  // Een school zonder lesopdrachten begint in de lessentabel. De keuze blijft staan terwijl je invult.
  const [lessonView, setLessonView] = useState<LessonView>(() => (data.lessons.length === 0 ? "tabel" : "lijst"));
  const [importing, setImporting] = useState<ImportKind | null>(null);
  const [workbookOpen, setWorkbookOpen] = useState<"excel" | "programma" | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);

  async function downloadData() {
    const logo = await fetchLogo();
    const today = new Intl.DateTimeFormat("nl-BE", { dateStyle: "long" }).format(new Date());
    // Met uitleg en keuzelijsten per kolom, zodat wie verder werkt in Excel weet wat er mag.
    const sheets = [aboutSheet(logo && sheetLogo(logo), today), ...withHelp(schoolSheets(data), data)];
    downloadBlob("roostr-gegevens.xlsx", new Blob([writeWorkbook(sheets)], { type: xlsxMime }));
  }
  const hasData = data.lessons.length + data.teachers.length + data.classes.length + data.rooms.length > 0;
  const counts: Record<Section, number | null> = {
    lesopdrachten: data.lessons.length,
    leerkrachten: data.teachers.length,
    klassen: data.classes.length,
    lokalen: data.rooms.length,
    dagindeling: null,
    voorkeuren: null,
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-6">
      {issues && issues.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Problemen in de gegevens">
          {issues.map((i, n) => (
            <li key={n} className="rounded-md bg-alarm-bg px-4 py-2 text-sm text-alarm">
              {i.message}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <nav className="mr-auto flex flex-wrap gap-1" aria-label="Soort gegevens">
          {(Object.keys(sectionLabels) as Section[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSection(s)}
              aria-current={section === s ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${
                section === s ? "bg-paper" : "text-ink-soft hover:bg-paper/60"
              }`}
            >
              {sectionLabels[s]}
              {counts[s] !== null && <span className="ml-1.5 text-xs font-normal text-ink-soft">{counts[s]}</span>}
            </button>
          ))}
  </nav>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button type="button" onClick={() => setWorkbookOpen("excel")} className="text-sm font-medium underline underline-offset-2">
            Hele school inlezen uit Excel
          </button>
          <button type="button" onClick={() => setWorkbookOpen("programma")} className="text-sm font-medium underline underline-offset-2">
            Overstappen van Untis of aSc
          </button>
          <button type="button" onClick={downloadData} className="text-sm font-medium underline underline-offset-2">
            Gegevens downloaden als Excel
          </button>
          {hasData && (
            <button
              type="button"
              onClick={() => {
                if (
                  !confirm(
                    "Alle lesopdrachten, leerkrachten, klassen en lokalen wissen? De dagindeling, vakanties en voorkeuren blijven. Tot je bewaart, kan je dit nog ongedaan maken.",
                  )
                )
                  return;
                update(clearSchoolData);
                setLessonView("tabel");
                setSection("lesopdrachten");
              }}
              className="text-sm font-medium text-alarm underline underline-offset-2"
            >
              Alle gegevens wissen
            </button>
          )}
        </div>
      </div>

      <section className="rounded-xl bg-paper p-5">
        {section === "lesopdrachten" && (
          <Lessons
            data={data}
            update={update}
            onImport={() => setImporting("lesopdrachten")}
            view={lessonView}
            onView={setLessonView}
            onOptions={() => setOptionsOpen(true)}
          />
        )}
        {section === "leerkrachten" && (
          <Teachers
            data={data}
            update={update}
            onImport={() => setImporting("leerkrachten")}
            onImportAvailability={() => setImporting("beschikbaarheid")}
            openFirst={focus?.section === "leerkrachten" && focus.open ? focus.id : null}
          />
        )}
        {section === "klassen" && <Classes data={data} update={update} onImport={() => setImporting("klassen")} />}
        {section === "lokalen" && (
          <Rooms data={data} update={update} onImport={() => setImporting("lokalen")} openFirst={focus?.section === "lokalen" && focus.open ? focus.id : null} />
        )}
        {section === "dagindeling" && <GridSettings data={data} update={update} onImportHolidays={() => setImporting("vrijedagen")} />}
        {section === "voorkeuren" && <WeightSettings data={data} update={update} />}
      </section>

      {importing && (
        <ImportDialog
          kind={importing}
          data={data}
          onImport={(next) => {
            update(() => next);
            // Ingelezen lesopdrachten kijk je na in de lijst: daar staan ook week, blokken en cluster.
            if (importing === "lesopdrachten") setLessonView("lijst");
          }}
          onClose={() => setImporting(null)}
        />
      )}
      {optionsOpen && (
        <OptionBlocksDialog
          data={data}
          onApply={(next) => {
            update(() => next);
            setLessonView("lijst");
          }}
          onClose={() => setOptionsOpen(false)}
        />
      )}
      {workbookOpen && (
        <WorkbookDialog
          source={workbookOpen}
          data={data}
          onImport={(next) => {
            update(() => next);
            setLessonView("lijst");
          }}
          onClose={() => setWorkbookOpen(null)}
        />
      )}
    </div>
  );
}

function Toolbar({ title, hint, onAdd, addLabel, onImport, children }: {
  title: string;
  hint?: string;
  onAdd?: () => void;
  addLabel?: string;
  onImport?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="mr-auto">
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint && <p className="text-xs text-ink-soft">{hint}</p>}
      </div>
      {children}
      {onImport && (
        <button type="button" onClick={onImport} className="text-sm font-medium underline underline-offset-2">
          Importeren uit Excel of CSV
        </button>
      )}
      {onAdd && (
        <button type="button" onClick={onAdd} className="rounded-lg bg-ink px-4 py-1.5 text-sm font-medium text-paper hover:bg-ink-deep">
          {addLabel}
        </button>
      )}
    </div>
  );
}

/** Meerdere namen tegelijk toevoegen aan een lijst; namen die er al staan komen er niet nog eens bij. */
function QuickNames({ label, placeholder, existing, one, many, onAdd }: {
  label: string;
  placeholder: string;
  existing: string[];
  one: string;
  many: string;
  onAdd: (names: string[]) => void;
}) {
  const [status, setStatus] = useState("");
  return (
    <div className="mb-3 max-w-xl" data-quick-names>
      <QuickAdd
        label={label}
        placeholder={placeholder}
        onStatus={setStatus}
        onAdd={(names) => {
          const fresh = names.filter((n) => !existing.some((e) => sameSubject(e, n))).map((n) => n.slice(0, 80));
          if (fresh.length > 0) onAdd(fresh);
          const known = names.length - fresh.length;
          if (fresh.length === 0) return known === 1 ? `Die ${one} staat er al.` : `Die ${many} staan er al.`;
          return `${fresh.length} ${fresh.length === 1 ? one : many} toegevoegd${known > 0 ? `, ${known} stond${known === 1 ? "" : "en"} er al` : ""}.`;
        }}
      />
      <p className="mt-1.5 min-h-5 text-sm text-ink-soft" role="status">
        {status}
      </p>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-mist px-4 py-6 text-center text-sm text-ink-soft">{children}</p>;
}

function Th({ children, className = "" }: { children?: React.ReactNode; className?: string }) {
  return <th className={`px-2 pb-2 text-left text-xs font-medium text-ink-soft ${className}`}>{children}</th>;
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="rounded-md px-2 py-1 text-ink-soft hover:bg-alarm-bg hover:text-alarm"
    >
      ×
    </button>
  );
}

/* ---------- Lesopdrachten ---------- */

type LessonView = "lijst" | "tabel";

function Lessons({ data, update, onImport, view, onView, onOptions }: {
  data: SchoolData;
  update: Update;
  onImport: () => void;
  view: LessonView;
  onView: (view: LessonView) => void;
  onOptions: () => void;
}) {
  const [filter, setFilter] = useState("");
  const types = useMemo(() => roomTypes(data), [data]);
  const canAdd = data.classes.length > 0;
  const shown = filter
    ? data.lessons.filter((l) => l.class_ids.includes(filter) || l.teacher_ids.includes(filter))
    : data.lessons;
  const hours = shown.reduce((sum, l) => sum + l.hours, 0);
  const abWeeks = usesWeeks(data);

  return (
    <>
      <Toolbar
        title="Lesopdrachten"
        hint={
          view === "tabel"
            ? "Per klas: hoeveel lesuren elk vak krijgt en wie het geeft."
            : "Wie geeft welk vak aan welke klas, hoeveel uur per week."
        }
        onImport={onImport}
        onAdd={
          canAdd && view === "lijst"
            ? () =>
                update((d) => ({
                  ...d,
                  lessons: [
                    ...d.lessons,
                    blankLesson(
                      d.teachers.some((t) => t.id === filter) ? filter : (d.teachers[0]?.id ?? null),
                      d.classes.some((c) => c.id === filter) ? filter : d.classes[0].id,
                    ),
                  ],
                }))
            : undefined
        }
        addLabel="Lesopdracht toevoegen"
      >
        <div className="flex rounded-lg bg-mist p-0.5" role="group" aria-label="Weergave van de lesopdrachten">
          {(["tabel", "lijst"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => onView(v)}
              className={`rounded-md px-3 py-1 text-sm font-medium ${view === v ? "bg-paper shadow-sm" : "text-ink-soft hover:text-ink"}`}
            >
              {v === "tabel" ? "Lessentabel" : "Lijst"}
            </button>
          ))}
        </div>
        {canAdd && (
          <button type="button" onClick={onOptions} className="rounded-lg px-3 py-1.5 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist">
            Keuzevakken indelen
          </button>
        )}
        {view === "lijst" && data.lessons.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            Toon
            <select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-md border border-rule bg-paper px-2 py-1">
              <option value="">alles</option>
              <optgroup label="Klassen">
                {data.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Leerkrachten">
                {data.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        )}
      </Toolbar>

      {view === "tabel" ? (
        <LessonTable
          data={data}
          update={update}
          onShowList={(classId) => {
            setFilter(classId);
            onView("lijst");
          }}
        />
      ) : data.lessons.length === 0 ? (
        <Empty>
          {canAdd
            ? "Nog geen lesopdrachten. Voeg er een toe, vul de lessentabel in of plak ze uit Excel."
            : "Vul de lessentabel in, of plak je lesopdrachten uit Excel: Roostr maakt de leerkrachten en klassen dan zelf aan."}
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[78rem] text-sm">
            <thead>
              <tr>
                <Th>Vak</Th>
                <Th>Klas</Th>
                <Th>Leerkracht</Th>
                <Th className="w-20 text-right">Uren</Th>
                <Th className="w-28">Week</Th>
                <Th>Lokaal</Th>
                <Th className="w-36">
                  <span title="Lesuren na elkaar op dezelfde dag en in hetzelfde lokaal. Een blokuur is een blok van 2 lesuren.">Blokken</span>
                </Th>
                <Th className="w-24 text-right">Max. per dag</Th>
                <Th className="w-40">
                  <span title="Liefst of alleen in de voormiddag of de namiddag, bv. praktijk alleen in de namiddag. De voormiddag loopt tot de middagpauze.">Moment</span>
                </Th>
                <Th className="w-28">
                  <span title="Dagen of lesuren waarop deze les nooit staat (bv. zwemmen niet op maandag, LO niet meteen na de middag).">Niet op</span>
                </Th>
                <Th className="w-32">
                  <span title="Lessen van dezelfde klas die tegelijk staan (bv. keuzevakken Latijn en Grieks).">Cluster</span>
                </Th>
                <Th className="w-32">
                  <span title="Geef lessen van een klas dezelfde naam (bv. sport bij LO en zwemmen): ze staan dan nooit op dezelfde dag.">Aparte dag</span>
                </Th>
                <Th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {shown.map((l) => (
                <LessonRow key={l.id} lesson={l} teachers={data.teachers} classes={data.classes} types={types} days={data.grid.days} periods={data.grid.periods} update={update} />
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-ink-soft">
            {shown.length} lesopdrachten, samen {hours} lesuren{abWeeks ? "" : " per week"}. Lessen met dezelfde cluster staan altijd
            tegelijk (bv. keuzevakken). Een blok is twee, drie of vier lesuren na elkaar in hetzelfde lokaal, nooit over de middag.
          </p>
          <p className="mt-1 text-xs text-ink-soft" data-week-hint>
            {abWeeks
              ? "Een les in week A of week B staat maar om de twee weken. Een A-les en een B-les mogen op hetzelfde lesuur staan, ook voor dezelfde klas, leerkracht of hetzelfde lokaal. Welke kalenderweek een A-week is, kies je bij Dagindeling."
              : "Staat een vak maar om de twee weken? Zet het dan in week A of week B: een A-les en een B-les mogen op hetzelfde lesuur staan."}
          </p>
        </div>
      )}
    </>
  );
}

/** "geen", "5, 6", "wo" of "ma, wo; 5, 6". */
const notOnLabel = (lesson: Lesson, days: string[]) => {
  const parts = [
    (lesson.not_days ?? []).map((d) => (days[d] ?? `dag ${d + 1}`).slice(0, 2).toLowerCase()).join(", "),
    (lesson.not_periods ?? []).map((p) => p + 1).join(", "),
  ].filter(Boolean);
  return parts.length ? parts.join("; ") : "geen";
};

const LessonRow = memo(function LessonRow({ lesson, teachers, classes, types, days, periods, update }: {
  lesson: Lesson;
  teachers: Teacher[];
  classes: SchoolClass[];
  types: string[];
  days: string[];
  periods: string[];
  update: Update;
}) {
  const patch = (p: Partial<Lesson>) =>
    update((d) => ({ ...d, lessons: d.lessons.map((l) => (l.id === lesson.id ? { ...l, ...p } : l)) }));
  const classNames = lesson.class_ids.map((id) => classes.find((c) => c.id === id)?.name ?? "?").join(" + ");
  const extraTeachers = lesson.teacher_ids.length - 1;

  return (
    <tr className="border-t border-rule" data-row={lesson.id}>
      <td>
        <input aria-label="Vak" value={lesson.subject} onChange={(e) => patch({ subject: e.target.value })} placeholder="Vak" className={cell} />
      </td>
      <td>
        <details name="klas-kiezer" className="relative">
          <summary className={`${cell} cursor-pointer list-none`}>{classNames || "Kies klas"}</summary>
          <div className="absolute z-10 mt-1 grid max-h-64 w-56 grid-cols-2 gap-1 overflow-y-auto rounded-lg bg-paper p-3 shadow-[0_0_0_1px_var(--color-rule),0_8px_24px_rgba(0,25,94,0.15)]">
            {classes.map((c) => {
              const checked = lesson.class_ids.includes(c.id);
              return (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    // De laatste klas kan je niet uitvinken: een lesopdracht heeft altijd een klas.
                    disabled={checked && lesson.class_ids.length === 1}
                    onChange={() =>
                      patch({
                        class_ids: checked ? lesson.class_ids.filter((id) => id !== c.id) : [...lesson.class_ids, c.id],
                      })
                    }
                    className="accent-ink"
                  />
                  {c.name}
                </label>
              );
            })}
          </div>
        </details>
      </td>
      <td>
        <div className="flex items-center">
          <select
            aria-label="Leerkracht"
            value={lesson.teacher_ids[0] ?? ""}
            onChange={(e) =>
              patch({ teacher_ids: e.target.value ? [e.target.value, ...lesson.teacher_ids.slice(1).filter((t) => t !== e.target.value)] : [] })
            }
            className={`${cell} ${lesson.teacher_ids.length === 0 ? "bg-warn-bg" : ""}`}
          >
            <option value="">nog geen leerkracht</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {extraTeachers > 0 && <span className="pr-2 text-xs whitespace-nowrap text-ink-soft">+{extraTeachers}</span>}
        </div>
      </td>
      <td>
        <input
          aria-label="Uren per week"
          type="number"
          min={1}
          max={40}
          value={lesson.hours}
          onChange={(e) => {
            const hours = Math.max(1, toNumber(e.target.value, 1));
            // Minder uren: er passen dan ook minder blokken in.
            const blocks = Math.min(lesson.double_periods ?? 0, maxBlocks(hours, blockSize(lesson)));
            patch({ hours, double_periods: blocks, ...(blocks < 2 ? { blocks_same_day: undefined } : {}) });
          }}
          className={num}
        />
      </td>
      <td>
        <select
          aria-label="Week"
          value={lesson.week ?? ""}
          onChange={(e) => patch({ week: e.target.value === "A" || e.target.value === "B" ? e.target.value : null })}
          className={cell}
        >
          <option value="">elke week</option>
          <option value="A">week A</option>
          <option value="B">week B</option>
        </select>
      </td>
      <td>
        <select aria-label="Soort lokaal" value={lesson.room_type} onChange={(e) => patch({ room_type: e.target.value })} className={cell}>
          {types.map((t) => (
            <option key={t} value={t}>
              {roomTypeLabels[t] ?? t}
            </option>
          ))}
        </select>
      </td>
      <td>
        <div className="flex items-center gap-1">
          <input
            aria-label="Aantal blokken"
            type="number"
            min={0}
            max={maxBlocks(lesson.hours, blockSize(lesson))}
            value={lesson.double_periods || ""}
            onChange={(e) => {
              const count = Math.min(maxBlocks(lesson.hours, blockSize(lesson)), toNumber(e.target.value, 0));
              // Per twee op één dag kan pas vanaf twee blokken.
              patch({ double_periods: count, ...(count < 2 ? { blocks_same_day: undefined } : {}) });
            }}
            placeholder="geen"
            className={`${num} w-14`}
          />
          {(lesson.double_periods ?? 0) > 0 && (
            <select
              aria-label="Lesuren per blok"
              title="Hoeveel lesuren na elkaar elk blok telt"
              value={blockSize(lesson)}
              onChange={(e) => {
                const size = Number(e.target.value);
                // Langere blokken: er passen er dan minder in de uren van de les.
                const blocks = Math.min(lesson.double_periods ?? 0, maxBlocks(lesson.hours, size));
                patch({ block_size: size === 2 ? undefined : size, double_periods: blocks, ...(blocks < 2 ? { blocks_same_day: undefined } : {}) });
              }}
              className={`${cell} w-auto`}
            >
              {blockSizes
                .filter((size) => size <= lesson.hours)
                .map((size) => (
                  <option key={size} value={size}>
                    × {size} u
                  </option>
                ))}
            </select>
          )}
          {(lesson.double_periods ?? 0) >= 2 && (
            <select
              aria-label={`Blokken van ${lesson.subject || "deze les"} per dag`}
              title="Een hele praktijkdag: twee blokken op dezelfde dag, bv. in de voormiddag en de namiddag"
              value={lesson.blocks_same_day ? "dag" : ""}
              onChange={(e) => patch({ blocks_same_day: e.target.value === "dag" ? true : undefined })}
              className={`${cell} w-auto`}
              data-blocks-same-day={lesson.blocks_same_day ? "ja" : "nee"}
            >
              <option value="">elk op een eigen dag</option>
              <option value="dag">per twee op één dag</option>
            </select>
          )}
        </div>
      </td>
      <td>
        <input
          aria-label="Maximum uren per dag"
          type="number"
          min={1}
          value={lesson.max_per_day ?? ""}
          onChange={(e) => patch({ max_per_day: toOptional(e.target.value) })}
          placeholder="geen"
          className={num}
        />
      </td>
      <td>
        <select
          aria-label={`Moment van ${lesson.subject || "deze les"}`}
          value={lesson.moment ?? ""}
          onChange={(e) => patch({ moment: (e.target.value || null) as Lesson["moment"] })}
          className={cell}
        >
          {momentOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </td>
      <td>
        <details
          name="niet-op-kiezer"
          className="relative"
          data-not-periods={(lesson.not_periods ?? []).map((p) => p + 1).join(",")}
          data-not-days={(lesson.not_days ?? []).join(",")}
        >
          <summary
            className={`${cell} cursor-pointer list-none`}
            aria-label={`Dagen en lesuren waarop ${lesson.subject || "deze les"} niet mag: ${notOnLabel(lesson, days)}`}
          >
            {notOnLabel(lesson, days)}
          </summary>
          <div className="absolute right-0 z-10 mt-1 grid max-h-80 w-56 gap-1 overflow-y-auto rounded-lg bg-paper p-3 shadow-[0_0_0_1px_var(--color-rule),0_8px_24px_rgba(0,25,94,0.15)]">
            <p className="mb-1 text-xs text-ink-soft">Nooit op deze dagen:</p>
            {days.map((name, d) => (
              <label key={`d${d}`} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={lesson.not_days?.includes(d) ?? false}
                  onChange={(e) => {
                    const rest = (lesson.not_days ?? []).filter((x) => x !== d);
                    const next = e.target.checked ? [...rest, d].sort((a, b) => a - b) : rest;
                    patch({ not_days: next.length > 0 ? next : undefined });
                  }}
                />
                {name}
              </label>
            ))}
            <p className="mt-2 mb-1 text-xs text-ink-soft">Nooit op deze lesuren, op geen enkele dag:</p>
            {periods.map((time, p) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={lesson.not_periods?.includes(p) ?? false}
                  onChange={(e) => {
                    const rest = (lesson.not_periods ?? []).filter((x) => x !== p);
                    const next = e.target.checked ? [...rest, p].sort((a, b) => a - b) : rest;
                    patch({ not_periods: next.length > 0 ? next : undefined });
                  }}
                />
                {ordinal(p + 1)} lesuur ({time})
              </label>
            ))}
          </div>
        </details>
      </td>
      <td>
        <input aria-label="Cluster" value={lesson.cluster ?? ""} onChange={(e) => patch({ cluster: e.target.value || null })} className={cell} />
      </td>
      <td>
        <input
          aria-label={`Aparte dag voor ${lesson.subject || "deze les"}`}
          value={lesson.day_group ?? ""}
          onChange={(e) => patch({ day_group: e.target.value || null })}
          placeholder="geen"
          className={cell}
        />
      </td>
      <td>
        <RemoveButton
          label={`${lesson.subject || "Lesopdracht"} verwijderen`}
          onClick={() => update((d) => ({ ...d, lessons: d.lessons.filter((l) => l.id !== lesson.id) }))}
        />
      </td>
    </tr>
  );
});

/* ---------- Leerkrachten ---------- */

function Teachers({ data, update, onImport, onImportAvailability, openFirst }: {
  data: SchoolData;
  update: Update;
  onImport: () => void;
  onImportAvailability: () => void;
  // De leerkracht van wie de beschikbaarheid meteen open staat.
  openFirst: string | null;
}) {
  const [openId, setOpenId] = useState<string | null>(openFirst);
  const open = data.teachers.find((t) => t.id === openId);
  // Het overzicht van de beschikbaarheid van iedereen; vanuit het overzicht keer je na één leerkracht terug.
  const [overview, setOverview] = useState<"dicht" | "open" | "terug">("dicht");
  const closeTeacher = () => {
    setOpenId(null);
    if (overview === "terug") setOverview("open");
  };
  // De leerkracht van wie je de lessen overdraagt (bv. aan een interim).
  const [transferId, setTransferId] = useState<string | null>(null);
  const transferFrom = data.teachers.find((t) => t.id === transferId) ?? null;
  const hoursOf = useMemo(() => {
    const own = new Map<string, Lesson[]>();
    for (const l of data.lessons) for (const t of l.teacher_ids) own.set(t, [...(own.get(t) ?? []), l]);
    // Met A- en B-weken: de uren van de drukste week.
    return new Map([...own].map(([id, lessons]) => [id, busiestWeekHours(lessons)]));
  }, [data.lessons]);
  const patch = (id: string, fn: (t: Teacher) => Teacher) =>
    update((d) => ({ ...d, teachers: d.teachers.map((t) => (t.id === id ? fn(t) : t)) }));
  const codes = useMemo(() => teacherCodes(data.teachers), [data.teachers]);

  return (
    <>
      <Toolbar
        title="Leerkrachten"
        hint="Klik op de beschikbaarheid om aan te duiden wanneer iemand niet kan of liever niet lesgeeft. Met een eigen lokaal staan de lessen van die leerkracht daar waar het kan."
        onImport={onImport}
        onAdd={() => update((d) => ({ ...d, teachers: [...d.teachers, blankTeacher()] }))}
        addLabel="Leerkracht toevoegen"
      >
        {data.teachers.length > 0 && (
          <button type="button" onClick={onImportAvailability} className="text-sm font-medium underline underline-offset-2">
            Beschikbaarheid importeren
          </button>
        )}
        {data.teachers.length > 0 && (
          <button type="button" onClick={() => setOverview("open")} className="text-sm font-medium underline underline-offset-2">
            Overzicht van de beschikbaarheid
          </button>
        )}
      </Toolbar>
      <QuickNames
        label="Meerdere leerkrachten tegelijk toevoegen"
        placeholder="Mevr. Peeters, Dhr. Janssens"
        existing={data.teachers.map((t) => t.name)}
        one="leerkracht"
        many="leerkrachten"
        onAdd={(names) => update((d) => ({ ...d, teachers: [...d.teachers, ...names.map((n) => blankTeacher(n))] }))}
      />
      {data.teachers.length === 0 ? (
        <Empty>Nog geen leerkrachten. Typ hierboven hun namen, met een komma ertussen, of plak een kolom uit Excel.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[83rem] text-sm">
            <thead>
              <tr>
                <Th>Naam</Th>
                <Th className="w-24">
                  <span title="De afkorting of roostercode, zoals in Smartschool of Untis. Leeg: Roostr maakt er een uit de naam (voor de export naar Untis).">Code</span>
                </Th>
                <Th className="w-32">Functie</Th>
                <Th className="w-24 text-right">Lesuren</Th>
                <Th className="w-24 text-right">
                  <span title="Hoeveel lesuren per week deze leerkracht hoort te geven. Roostr toont wie er nog uren te geven heeft of er te veel heeft.">Opdracht</span>
                </Th>
                <Th className="w-28 text-right">Max. per dag</Th>
                <Th className="w-28 text-right">
                  <span title="Op een dag met les minstens zoveel lesuren, zodat niemand voor één of twee lesuren naar school komt.">Min. per dag</span>
                </Th>
                <Th className="w-28 text-right">Max. dagen</Th>
                <Th className="w-28 text-right">
                  <span title="Hoogstens zoveel lesuren na elkaar. De middagpauze onderbreekt, een korte pauze niet.">Max. na elkaar</span>
                </Th>
                <Th className="w-28 text-right">
                  <span title="Liefst minstens zoveel voormiddagen of namiddagen per week zonder les (bv. 1 voor een vrije namiddag). Halve dagen waarop de school dicht is, tellen niet mee.">Vrije halve dagen</span>
                </Th>
                <Th className="w-44">Eigen lokaal</Th>
                <Th>Beschikbaarheid</Th>
                <Th className="w-28" />
              </tr>
            </thead>
            <tbody>
              {data.teachers.map((t) => (
                <tr key={t.id} className="border-t border-rule" data-row={t.id}>
                  <td>
                    <input aria-label="Naam" value={t.name} onChange={(e) => patch(t.id, (x) => ({ ...x, name: e.target.value }))} placeholder="Naam" className={cell} />
                  </td>
                  <td>
                    <input
                      aria-label={`Code van ${t.name || "deze leerkracht"}`}
                      value={t.code ?? ""}
                      maxLength={20}
                      onChange={(e) => patch(t.id, (x) => ({ ...x, code: e.target.value.trim() ? e.target.value : null }))}
                      placeholder={codes.get(t.id)}
                      className={cell}
                    />
                  </td>
                  <td>
                    <select
                      aria-label="Functie"
                      title="Een begeleider of therapeut kan je in de lessentabel naast de leerkracht bij een les zetten."
                      value={t.role ?? "leerkracht"}
                      onChange={(e) => patch(t.id, (x) => ({ ...x, role: e.target.value === "leerkracht" ? null : (e.target.value as StaffRole) }))}
                      className={cell}
                    >
                      {(Object.keys(staffRoleLabels) as StaffRole[]).map((r) => (
                        <option key={r} value={r}>
                          {staffRoleLabels[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td
                    className={`px-2 text-right ${
                      t.target_hours == null
                        ? "text-ink-soft"
                        : (hoursOf.get(t.id) ?? 0) > t.target_hours
                          ? "font-semibold text-alarm"
                          : (hoursOf.get(t.id) ?? 0) === t.target_hours
                            ? "font-semibold text-good"
                            : ""
                    }`}
                    data-teacher-load
                  >
                    {hoursOf.get(t.id) ?? 0}
                  </td>
                  <td>
                    <input
                      aria-label="Opdracht in lesuren per week"
                      type="number"
                      min={1}
                      max={60}
                      value={t.target_hours ?? ""}
                      onChange={(e) => {
                        const hours = toOptional(e.target.value);
                        patch(t.id, (x) => ({ ...x, target_hours: hours === null ? null : Math.min(60, hours) }));
                      }}
                      placeholder="geen"
                      className={num}
                    />
                  </td>
                  <td>
                    <input
                      aria-label="Maximum lesuren per dag"
                      type="number"
                      min={1}
                      value={t.max_periods_per_day ?? ""}
                      onChange={(e) => patch(t.id, (x) => ({ ...x, max_periods_per_day: toOptional(e.target.value) }))}
                      placeholder="geen"
                      className={num}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Minstens lesuren op een lesdag voor ${t.name || "deze leerkracht"}`}
                      title="Op een dag met les minstens zoveel lesuren, zodat niemand voor één of twee lesuren naar school komt."
                      type="number"
                      min={1}
                      max={data.grid.periods.length}
                      value={t.min_periods_per_day ?? ""}
                      onChange={(e) => patch(t.id, (x) => ({ ...x, min_periods_per_day: toOptional(e.target.value) }))}
                      placeholder="geen"
                      className={num}
                    />
                  </td>
                  <td>
                    <input
                      aria-label="Maximum dagen per week"
                      title="Voor deeltijdse leerkrachten: op hoogstens zoveel dagen les."
                      type="number"
                      min={1}
                      max={data.grid.days.length}
                      value={t.max_days_per_week ?? ""}
                      onChange={(e) => patch(t.id, (x) => ({ ...x, max_days_per_week: toOptional(e.target.value) }))}
                      placeholder="geen"
                      className={num}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Hoogstens lesuren na elkaar voor ${t.name || "deze leerkracht"}`}
                      title="Hoogstens zoveel lesuren na elkaar. De middagpauze onderbreekt, een korte pauze niet."
                      type="number"
                      min={1}
                      max={data.grid.periods.length}
                      value={t.max_consecutive ?? ""}
                      onChange={(e) => patch(t.id, (x) => ({ ...x, max_consecutive: toOptional(e.target.value) }))}
                      placeholder="geen"
                      className={num}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Vrije halve dagen voor ${t.name || "deze leerkracht"}`}
                      title="Liefst minstens zoveel voormiddagen of namiddagen per week zonder les. Halve dagen waarop de school dicht is, tellen niet mee."
                      type="number"
                      min={1}
                      max={10}
                      value={t.free_half_days ?? ""}
                      onChange={(e) => patch(t.id, (x) => ({ ...x, free_half_days: toOptional(e.target.value) }))}
                      placeholder="geen"
                      className={num}
                    />
                  </td>
                  <td>
                    <RoomSelect
                      label="Eigen lokaal"
                      rooms={data.rooms}
                      value={t.home_room_id}
                      onChange={(home_room_id) => patch(t.id, (x) => ({ ...x, home_room_id }))}
                    />
                  </td>
                  <td>
                    <button type="button" onClick={() => setOpenId(t.id)} className={`${cell} text-left underline decoration-rule underline-offset-4`}>
                      {t.unavailable.length === 0 && t.wishes.length === 0
                        ? "Altijd beschikbaar"
                        : [
                            t.unavailable.length > 0 ? `${t.unavailable.length} u niet` : null,
                            t.wishes.length > 0 ? `${t.wishes.length} u liever niet` : null,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                    </button>
                  </td>
                  <td className="whitespace-nowrap text-right">
                    {(hoursOf.get(t.id) ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setTransferId(t.id)}
                        aria-label={`Lessen van ${t.name || "deze leerkracht"} overdragen`}
                        title="Alle lesopdrachten aan een andere leerkracht geven, bv. een interim"
                        className="rounded-md px-2 py-1 text-xs font-medium text-ink-soft underline underline-offset-2 hover:text-ink"
                      >
                        Overdragen
                      </button>
                    )}
                    <RemoveButton
                      label={`${t.name || "Leerkracht"} verwijderen`}
                      onClick={() => {
                        const n = lessonsUsing(data, "teacher", t.id);
                        if (n === 0 || confirm(`${t.name} geeft ${n} lesopdrachten. Die blijven staan, maar zonder leerkracht. Toch verwijderen?`)) {
                          update((d) => removeTeacher(d, t.id));
                        }
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {transferFrom && (
        <TransferDialog
          key={transferFrom.id}
          data={data}
          from={transferFrom}
          onClose={() => setTransferId(null)}
          onTransfer={(to, remove) => {
            update((d) => transferLessons(d, transferFrom.id, to, remove).data);
            setTransferId(null);
          }}
        />
      )}

      {open && (
        <Modal labelledBy="beschikbaarheid-title" onClose={closeTeacher}>
          <div className="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-paper p-6 text-ink">
            <h3 id="beschikbaarheid-title" className="text-xl font-semibold">
              Beschikbaarheid van {open.name || "deze leerkracht"}
            </h3>
            <p className="text-sm text-ink-soft">
              Klik op een lesuur om te wisselen tussen vrij, niet beschikbaar en liever niet. Klik op een dag of een
              lesuurnummer om die hele rij in één keer te wisselen.
            </p>
            <SlotGrid
              days={data.grid.days}
              periods={data.grid.periods}
              stateOf={(slot) => (data.grid.closed.some((s) => sameSlot(s, slot)) ? "gesloten" : availabilityOf(open, slot))}
              locked={(slot) => data.grid.closed.some((s) => sameSlot(s, slot))}
              onToggle={(slot) => patch(open.id, (t) => cycleAvailability(t, slot))}
              cycle={["vrij", "niet", "liever_niet"]}
              onToggleMany={(presses) => patch(open.id, (t) => presses.reduce(cycleAvailability, t))}
            />
            <SlotLegend states={["vrij", "niet", "liever_niet", "gesloten"]} />
            <button type="button" onClick={closeTeacher} className="self-end rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
              Klaar
            </button>
          </div>
        </Modal>
      )}
      {overview === "open" && (
        <Modal labelledBy="overzicht-beschikbaarheid-title" onClose={() => setOverview("dicht")}>
          <div className="flex w-full max-w-3xl flex-col gap-4 rounded-xl bg-paper p-6 text-ink">
            <h3 id="overzicht-beschikbaarheid-title" className="text-xl font-semibold">
              Beschikbaarheid van iedereen
            </h3>
            <p className="text-sm text-ink-soft">
              Per lesuur hoeveel leerkrachten niet kunnen of liever geen les hebben. Klik op een lesuur voor de namen, en op een naam om die beschikbaarheid aan te passen.
            </p>
            <AvailabilityOverview
              data={data}
              onEdit={(id) => {
                setOverview("terug");
                setOpenId(id);
              }}
            />
            <button type="button" onClick={() => setOverview("dicht")} className="self-end rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
              Sluiten
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Alle lesopdrachten van één leerkracht naar een andere of een nieuwe leerkracht. Het rooster blijft gelijk. */
function TransferDialog({ data, from, onClose, onTransfer }: {
  data: SchoolData;
  from: Teacher;
  onClose: () => void;
  onTransfer: (to: { id: string } | { name: string }, remove: boolean) => void;
}) {
  const others = data.teachers.filter((t) => t.id !== from.id);
  const [target, setTarget] = useState<string>(others[0]?.id ?? "nieuw");
  const [name, setName] = useState("");
  const [remove, setRemove] = useState(false);
  const own = data.lessons.filter((l) => l.teacher_ids.includes(from.id));
  const hours = busiestWeekHours(own);
  const fromName = from.name || "deze leerkracht";
  const ready = target !== "nieuw" || name.trim().length > 0;
  return (
    <Modal labelledBy="overdragen-title" onClose={onClose} data-transfer>
      <form
        className="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-paper p-6 text-ink"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onTransfer(target === "nieuw" ? { name } : { id: target }, remove);
        }}
      >
        <h3 id="overdragen-title" className="text-xl font-semibold">
          Lessen van {fromName} overdragen
        </h3>
        <p className="text-sm leading-relaxed text-ink-soft">
          {own.length === 1 ? "1 lesopdracht" : `${own.length} lesopdrachten`} ({hours} {hours === 1 ? "lesuur" : "lesuren"} per week) gaan naar een andere
          leerkracht, bv. een interim of wie de opdracht overneemt. Het rooster blijft hetzelfde; heeft die leerkracht dan al les,
          dan toont Roostr dat bij het rooster.
        </p>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Naar
          <select value={target} onChange={(e) => setTarget(e.target.value)} className="rounded-md border border-rule bg-paper px-2 py-2 font-normal">
            {others.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name || "Naamloze leerkracht"}
              </option>
            ))}
            <option value="nieuw">Een nieuwe leerkracht…</option>
          </select>
        </label>
        {target === "nieuw" && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            Naam van de nieuwe leerkracht
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="rounded-md border border-rule px-2 py-2 font-normal" />
          </label>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
          {fromName} daarna uit de lijst halen
        </label>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium underline underline-offset-2">
            Annuleren
          </button>
          <button type="submit" disabled={!ready} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
            Overdragen
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Keuzelijst voor het eigen of vaste lokaal. "geen" haalt de voorkeur weg. */
function RoomSelect({ label, rooms, value, onChange }: { label: string; rooms: Room[]; value: string | null | undefined; onChange: (id: string | null) => void }) {
  return (
    <select aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={`${cell} ${value ? "" : "text-ink-soft"}`}>
      <option value="">geen</option>
      {rooms.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </select>
  );
}

/* ---------- Klassen ---------- */

function Classes({ data, update, onImport }: { data: SchoolData; update: Update; onImport: () => void }) {
  const patch = (id: string, p: Partial<SchoolClass>) =>
    update((d) => ({ ...d, classes: d.classes.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  // De klas waarvan je aanklikt wanneer ze niet op school is (stage, zwemmen elders).
  const [awayId, setAwayId] = useState<string | null>(null);
  const away = data.classes.find((c) => c.id === awayId) ?? null;
  const openSlots = data.grid.days.length * data.grid.periods.length - data.grid.closed.length;
  const awayText = (present: number, c: SchoolClass) =>
    [present === openSlots && !c.wishes?.length ? "Altijd" : "", present < openSlots ? `${openSlots - present} u niet` : "", c.wishes?.length ? `${c.wishes.length} u liever niet` : ""]
      .filter(Boolean)
      .join(", ");
  // Lessen uit dezelfde cluster tellen één keer; met A- en B-weken telt de drukste week.
  const hoursOf = (id: string) => busiestWeekHours(data.lessons.filter((l) => l.class_ids.includes(id)), true);
  const campuses = useMemo(() => campusesOf(data), [data]);
  const withCampus = campuses.length > 0 || data.classes.some((c) => c.campus);

  return (
    <>
      <Toolbar
        title="Klassen"
        hint={`De week telt ${openSlots} lesuren. Met een vast lokaal krijgt de klas haar lessen daar waar het kan.${
          withCampus ? " Met een campus krijgt de klas haar lessen op die campus, behalve in een vaklokaal dat alleen elders bestaat." : ""
        }`}
        onImport={onImport}
        onAdd={() => update((d) => ({ ...d, classes: [...d.classes, blankClass()] }))}
        addLabel="Klas toevoegen"
      />
      <QuickNames
        label="Meerdere klassen tegelijk toevoegen"
        placeholder="1A, 1B, 1C"
        existing={data.classes.map((c) => c.name)}
        one="klas"
        many="klassen"
        onAdd={(names) => update((d) => ({ ...d, classes: [...d.classes, ...names.map((n) => blankClass(n))] }))}
      />
      {data.classes.length === 0 ? (
        <Empty>Nog geen klassen. Typ hierboven hun namen, met een komma ertussen.</Empty>
      ) : (
        <table className={`w-full ${withCampus ? "max-w-6xl" : "max-w-5xl"} text-sm`}>
          <thead>
            <tr>
              <Th>Naam</Th>
              <Th className="w-32 text-right">Leerlingen</Th>
              <Th className="w-32 text-right">Lesuren</Th>
              <Th className="w-36 text-right">Max. per dag</Th>
              <Th className="w-44">
                <span title="De eigen leerkracht van de klas. Bij Voorkeuren kan je laten meetellen dat elke dag bij de klastitularis begint.">Klastitularis</span>
              </Th>
              <Th className="w-44">Vast lokaal</Th>
              {withCampus && <Th className="w-40">Campus</Th>}
              <Th className="w-40">Op school</Th>
              <Th className="w-24 text-center">
                <span title="De klas komt met de bus: elke dag les van het eerste tot het laatste lesuur waarop ze op school is. Springuren ertussen mogen.">Busvervoer</span>
              </Th>
              <Th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {data.classes.map((c) => {
              const hours = hoursOf(c.id);
              const present = classOpenSlots(data, c);
              return (
                <tr key={c.id} className="border-t border-rule" data-row={c.id}>
                  <td>
                    <input aria-label="Naam" value={c.name} onChange={(e) => patch(c.id, { name: e.target.value })} placeholder="Naam" className={cell} />
                  </td>
                  <td>
                    <input aria-label="Aantal leerlingen" type="number" min={0} value={c.size} onChange={(e) => patch(c.id, { size: toNumber(e.target.value, 0) })} className={num} />
                  </td>
                  <td className={`px-2 text-right ${hours > present ? "font-semibold text-alarm" : "text-ink-soft"}`}>
                    {hours} / {present}
                  </td>
                  <td>
                    <input
                      aria-label="Maximum lesuren per dag"
                      type="number"
                      min={1}
                      value={c.max_periods_per_day ?? ""}
                      onChange={(e) => patch(c.id, { max_periods_per_day: toOptional(e.target.value) })}
                      placeholder="geen"
                      className={num}
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`Klastitularis van ${c.name || "deze klas"}`}
                      value={c.titular_id ?? ""}
                      onChange={(e) => patch(c.id, { titular_id: e.target.value || null })}
                      className={`${cell} ${c.titular_id ? "" : "text-ink-soft"}`}
                    >
                      <option value="">geen</option>
                      {data.teachers
                        .filter((t) => t.id === c.titular_id || (t.role !== "therapeut" && t.role !== "begeleider"))
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                    </select>
                  </td>
                  <td>
                    <RoomSelect label="Vast lokaal" rooms={data.rooms} value={c.home_room_id} onChange={(home_room_id) => patch(c.id, { home_room_id })} />
                  </td>
                  {withCampus && (
                    <td>
                      <select
                        aria-label="Campus"
                        value={c.campus ?? ""}
                        onChange={(e) => patch(c.id, { campus: e.target.value || null })}
                        className={cell}
                      >
                        <option value="">geen</option>
                        {/* Een campus die bij geen enkel lokaal meer staat, blijft zichtbaar tot je ze weghaalt. */}
                        {[...new Set([...campuses, ...(c.campus ? [c.campus] : [])])].map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td>
                    <button
                      type="button"
                      onClick={() => setAwayId(c.id)}
                      aria-label={`${awayText(present, c)}: wanneer ${c.name || "deze klas"} niet op school is of liever geen les heeft`}
                      className={`${cell} text-left underline decoration-rule underline-offset-4`}
                      data-class-away={c.unavailable?.length ?? 0}
                      data-class-wishes={c.wishes?.length ?? 0}
                    >
                      {awayText(present, c)}
                    </button>
                  </td>
                  <td className="text-center">
                    <input
                      type="checkbox"
                      aria-label={`${c.name || "Deze klas"} komt met de bus: elke dag tot het laatste lesuur`}
                      checked={c.full_days ?? false}
                      onChange={(e) => patch(c.id, { full_days: e.target.checked || undefined })}
                      className="size-4 accent-ink"
                      data-full-days={c.full_days ? "ja" : "nee"}
                    />
                  </td>
                  <td>
                    <RemoveButton
                      label={`${c.name || "Klas"} verwijderen`}
                      onClick={() => {
                        const n = lessonsUsing(data, "class", c.id);
                        if (n === 0 || confirm(`${c.name} heeft ${n} lesopdrachten. Die verdwijnen mee. Toch verwijderen?`)) {
                          update((d) => removeClass(d, c.id));
                        }
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {away && (
        <Modal labelledBy="klas-weg-title" onClose={() => setAwayId(null)}>
          <div className="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-paper p-6 text-ink">
            <h3 id="klas-weg-title" className="text-xl font-semibold">
              Wanneer is {away.name || "deze klas"} niet op school?
            </h3>
            <p className="text-sm text-ink-soft">
              Klik de lesuren aan waarop de klas op stage is, gaat zwemmen of om een andere reden elders zit. Ze krijgt dan geen les, en die uren tellen niet als springuur. Klik nog eens voor &ldquo;liever niet&rdquo;: dan krijgt de klas er liefst geen les (bv. niet het laatste lesuur voor de eerste graad), maar het mag als het niet anders kan. Een klik op een dag of een lesuurnummer wisselt de hele rij.
            </p>
            <SlotGrid
              days={data.grid.days}
              periods={data.grid.periods}
              stateOf={(slot) =>
                data.grid.closed.some((s) => sameSlot(s, slot))
                  ? "gesloten"
                  : away.unavailable?.some((s) => sameSlot(s, slot))
                    ? "weg"
                    : away.wishes?.some((w) => sameSlot(w.slot, slot))
                      ? "liever_niet"
                      : "vrij"
              }
              locked={(slot) => data.grid.closed.some((s) => sameSlot(s, slot))}
              onToggle={(slot) => update((d) => ({ ...d, classes: d.classes.map((c) => (c.id === away.id ? cycleClassSlot(c, slot) : c)) }))}
              cycle={["vrij", "weg", "liever_niet"]}
              onToggleMany={(presses) => update((d) => ({ ...d, classes: d.classes.map((c) => (c.id === away.id ? presses.reduce(cycleClassSlot, c) : c)) }))}
            />
            <SlotLegend states={["vrij", "weg", "liever_niet", "gesloten"]} />
            <button type="button" onClick={() => setAwayId(null)} className="self-end rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
              Klaar
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/* ---------- Lokalen ---------- */

function Rooms({ data, update, onImport, openFirst }: { data: SchoolData; update: Update; onImport: () => void; openFirst?: string | null }) {
  const types = useMemo(() => roomTypes(data), [data]);
  const patch = (id: string, p: Partial<Room>) =>
    update((d) => ({ ...d, rooms: d.rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const campuses = useMemo(() => campusesOf(data), [data]);
  const missing = campuses.length > 0 ? data.rooms.filter((r) => !r.campus).length : 0;
  const [quickType, setQuickType] = useState("klas");
  const [status, setStatus] = useState("");
  const homeless = data.classes.filter((c) => !c.home_room_id && c.name.trim()).length;
  // Het lokaal waarvan je aanklikt wanneer het elke week niet beschikbaar is.
  const [closedId, setClosedId] = useState<string | null>(openFirst ?? null);
  const closedRoom = data.rooms.find((r) => r.id === closedId) ?? null;
  const isClosed = (slot: Slot) => data.grid.closed.some((s) => sameSlot(s, slot));
  const closedText = (r: Room) => {
    const n = (r.unavailable ?? []).filter((s) => !isClosed(s)).length;
    return n === 0 ? "Altijd" : `${n} u niet`;
  };
  const addRooms = (names: string[]) => {
    const fresh = names.filter((n) => !data.rooms.some((r) => sameSubject(r.name, n))).map((n) => n.slice(0, 80));
    if (fresh.length > 0) update((d) => ({ ...d, rooms: [...d.rooms, ...fresh.map((n) => blankRoom(n, quickType))] }));
    const known = names.length - fresh.length;
    if (fresh.length === 0) return known === 1 ? "Dat lokaal staat er al." : "Die lokalen staan er al.";
    return `${fresh.length} ${fresh.length === 1 ? "lokaal" : "lokalen"} toegevoegd${known > 0 ? `, ${known} stond${known === 1 ? "" : "en"} er al` : ""}.`;
  };
  const classRooms = () => {
    const { added } = roomsForClasses(data);
    setStatus(added === 0 ? "Elke klas heeft al een lokaal." : `${added} ${added === 1 ? "klaslokaal" : "klaslokalen"} gemaakt en als vast lokaal van de klas ingesteld.`);
    if (added > 0) update((d) => roomsForClasses(d).data);
  };

  return (
    <>
      <Toolbar
        title="Lokalen"
        hint="Een lesopdracht krijgt een lokaal van de juiste soort met genoeg plaatsen. Heeft de school meer dan één campus, vul dan bij elk lokaal de campus in: Roostr zet dan geen twee lesuren na elkaar op een andere campus."
        onImport={onImport}
        onAdd={() => update((d) => ({ ...d, rooms: [...d.rooms, blankRoom()] }))}
        addLabel="Lokaal toevoegen"
      />
      <div className="mb-2 flex flex-wrap items-end gap-3" data-room-start>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-soft">
          Soort
          <select value={quickType} onChange={(e) => setQuickType(e.target.value)} className="rounded-md border border-rule bg-paper px-2 py-1.5 text-sm font-normal text-ink">
            {types.map((t) => (
              <option key={t} value={t}>
                {roomTypeLabels[t] ?? t}
              </option>
            ))}
          </select>
        </label>
        <div className="w-full max-w-md">
          <QuickAdd label="Lokalen toevoegen" placeholder="A101, A102, A103" onAdd={addRooms} onStatus={setStatus} />
        </div>
        {homeless > 0 && (
          <button type="button" onClick={classRooms} className="rounded-md border border-rule bg-paper px-3 py-1.5 text-sm font-medium hover:bg-mist">
            Geef elke klas een eigen klaslokaal
          </button>
        )}
      </div>
      <p className="mb-3 min-h-5 text-sm text-ink-soft" role="status" data-room-status>
        {status}
      </p>
      {data.rooms.length === 0 ? (
        <Empty>Nog geen lokalen. Typ hierboven de namen, of geef elke klas in één keer een eigen klaslokaal.</Empty>
      ) : (
        <table className="w-full max-w-4xl text-sm" data-rooms>
          <thead>
            <tr>
              <Th>Naam</Th>
              <Th>Soort</Th>
              <Th className="w-32 text-right">Plaatsen</Th>
              <Th className="w-44">Campus</Th>
              <Th className="w-28">Beschikbaar</Th>
              <Th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {data.rooms.map((r) => (
              <tr key={r.id} className="border-t border-rule" data-row={r.id}>
                <td>
                  <input aria-label="Naam" value={r.name} onChange={(e) => patch(r.id, { name: e.target.value })} placeholder="Naam" className={cell} />
                </td>
                <td>
                  <select aria-label="Soort" value={r.type} onChange={(e) => patch(r.id, { type: e.target.value })} className={cell}>
                    {types.map((t) => (
                      <option key={t} value={t}>
                        {roomTypeLabels[t] ?? t}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input aria-label="Plaatsen" type="number" min={0} value={r.capacity} onChange={(e) => patch(r.id, { capacity: toNumber(e.target.value, 0) })} className={num} />
                </td>
                <td>
                  <input
                    aria-label="Campus"
                    list="campussen"
                    maxLength={40}
                    value={r.campus ?? ""}
                    onChange={(e) => patch(r.id, { campus: e.target.value || null })}
                    onBlur={(e) => patch(r.id, { campus: e.target.value.trim() || null })}
                    placeholder={campuses.length > 0 ? "nog invullen" : "geen"}
                    className={`${cell} ${campuses.length > 0 && !r.campus ? "placeholder:text-alarm" : ""}`}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => setClosedId(r.id)}
                    aria-label={`${closedText(r)}: wanneer ${r.name || "dit lokaal"} niet beschikbaar is`}
                    className={`${cell} text-left underline decoration-rule underline-offset-4`}
                    data-room-closed={(r.unavailable ?? []).length}
                  >
                    {closedText(r)}
                  </button>
                </td>
                <td>
                  <RemoveButton label={`${r.name || "Lokaal"} verwijderen`} onClick={() => update((d) => removeRoom(d, r.id))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {closedRoom && (
        <Modal labelledBy="lokaal-dicht-title" onClose={() => setClosedId(null)}>
          <div className="flex w-full max-w-lg flex-col gap-4 rounded-xl bg-paper p-6 text-ink">
            <h3 id="lokaal-dicht-title" className="text-xl font-semibold">
              Wanneer is {closedRoom.name || "dit lokaal"} niet beschikbaar?
            </h3>
            <p className="text-sm text-ink-soft">
              Klik de lesuren aan waarop het lokaal elke week niet te gebruiken is, bv. een sporthal die de gemeente of een andere school dan gebruikt. Roostr zet er dan geen les, en niemand kan het dan reserveren. Een klik op een dag of een lesuurnummer wisselt de hele rij.
            </p>
            <SlotGrid
              days={data.grid.days}
              periods={data.grid.periods}
              stateOf={(slot) => (isClosed(slot) ? "gesloten" : closedRoom.unavailable?.some((s) => sameSlot(s, slot)) ? "niet" : "vrij")}
              locked={isClosed}
              onToggle={(slot) => update((d) => ({ ...d, rooms: d.rooms.map((r) => (r.id === closedRoom.id ? toggleRoomSlot(r, slot) : r)) }))}
              cycle={["vrij", "niet"]}
              onToggleMany={(presses) => update((d) => ({ ...d, rooms: d.rooms.map((r) => (r.id === closedRoom.id ? presses.reduce(toggleRoomSlot, r) : r)) }))}
            />
            <SlotLegend states={["vrij", "niet", "gesloten"]} />
            <button type="button" onClick={() => setClosedId(null)} className="self-end rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper">
              Klaar
            </button>
          </div>
        </Modal>
      )}
      <datalist id="campussen">
        {campuses.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {campuses.length > 0 && (
        <p className="mt-4 max-w-3xl text-sm text-ink-soft" data-campus-summary>
          {campuses.length === 1
            ? `Alle lokalen met een campus liggen op ${campuses[0]}. Verplaatsingstijd telt pas vanaf twee campussen.`
            : `${campuses.length} campussen: ${campuses.join(", ")}. Wisselen van campus kan in de middagpauze of in een vrij lesuur; dat stel je in bij Dagindeling.`}
          {missing > 0 && (
            <span className="font-semibold text-alarm">
              {" "}
              {missing === 1 ? "Eén lokaal heeft nog geen campus." : `${missing} lokalen hebben nog geen campus.`}
            </span>
          )}
        </p>
      )}
    </>
  );
}

/* ---------- Dagindeling ---------- */

// Vlaamse rangtelwoorden: 1ste, 2de, 3de ... 8ste.
const ordinal = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

// De datum van vandaag is er pas in de browser; op de server is hij null.
const useToday = () =>
  useSyncExternalStore(
    () => () => {},
    () => new Date().toDateString(),
    () => null,
  );

/** Voor scholen met A- en B-weken: welke kalenderweek is een A-week? */
function WeekStart({ data, update }: { data: SchoolData; update: Update }) {
  const today = useToday();
  const skip = !!data.grid.ab_skip_holidays;
  const now = today ? new Date(today) : null;
  const week = now && weekOfDate(data.grid, now);
  const holidayWeek = now && skip && isHolidayWeek(holidaysOf(data.grid), mondayOf(now));
  return (
    <div className="flex flex-col gap-2" data-week-start>
      <label className="flex flex-wrap items-center gap-3 text-sm font-semibold">
        Een dag in een A-week
        <input
          type="date"
          value={data.grid.a_week_start ?? ""}
          onChange={(e) => update((x) => ({ ...x, grid: { ...x.grid, a_week_start: e.target.value || null } }))}
          className="rounded-md border border-rule bg-paper px-2 py-1 font-normal"
        />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={skip}
          onChange={(e) => update((x) => ({ ...x, grid: { ...x.grid, ab_skip_holidays: e.target.checked } }))}
          className="mt-1 accent-ink"
        />
        Vakantieweken tellen niet mee
      </label>
      <p className="text-sm text-ink-soft">
        {skip
          ? "De weken wisselen af, maar een week zonder lesdag (zie de vakanties hieronder) telt niet mee: na de herfstvakantie gaat de afwisseling verder waar ze was."
          : "De weken wisselen elke kalenderweek af, ook tijdens een vakantie."}{" "}
        Kies je geen dag, dan is de week van 1 september een A-week.
        {week && (holidayWeek ? ` Deze week is er geen les; de eerstvolgende lesweek is week ${week}.` : ` Deze week is week ${week}.`)} Roostr
        gebruikt dit voor de agenda en om te tonen welke week het nu is.
      </p>
    </div>
  );
}

/** Vakanties en lesvrije dagen: de agenda slaat ze over. */
function Holidays({ data, update, onImport }: { data: SchoolData; update: Update; onImport: () => void }) {
  const today = useToday();
  const holidays = data.grid.holidays ?? [];
  const setHolidays = (next: Holiday[]) => update((x) => ({ ...x, grid: { ...x.grid, holidays: next } }));
  const edit = (index: number, patch: Partial<Holiday>) =>
    setHolidays(
      holidays.map((h, i) => {
        if (i !== index) return h;
        const changed = { ...h, ...patch };
        // Een einde vóór het begin schuift mee, zodat de periode geldig blijft.
        if (changed.end < changed.start) return patch.start ? { ...changed, end: changed.start } : { ...changed, start: changed.end };
        return changed;
      }),
    );
  const firstYear = today ? schoolYearStart(new Date(today)) : null;
  const dateInput = "rounded-md border border-rule bg-paper px-2 py-1";
  return (
    <div className="flex flex-col gap-3" data-holidays>
      <div>
        <h3 className="text-sm font-semibold">Vakanties en vrije dagen</h3>
        <p className="mt-1 max-w-3xl text-sm text-ink-soft">
          Op deze dagen is er geen les. De agenda die leerkrachten en klassen downloaden slaat ze over. Vul de Vlaamse
          schoolvakanties in één keer in en voeg daarna de eigen vrije dagen van de school toe, zoals een pedagogische
          studiedag of een facultatieve verlofdag. Is alleen de voormiddag of de namiddag vrij, bijvoorbeeld voor een
          oudercontact of een klassenraad, kies dat dan bij de dag: de namiddag begint na de middagpauze. Geldt een dag
          alleen voor enkele klassen, zoals een uitstap, een stageperiode of examens, kies dan die klassen: hun lessen
          vallen weg en hun leerkrachten zijn vrij voor vervangingen. Gaat een klas een tijdlang elke week op dezelfde
          dag op stage of zwemmen, kies dan die dag bij de periode, bijvoorbeeld elke donderdag van januari tot maart.
        </p>
      </div>
      {holidays.length > 0 && (
        <ul className="flex flex-col gap-2">
          {holidays.map((h, i) => (
            <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-holiday>
              <input
                aria-label={`Naam van vrije periode ${i + 1}`}
                value={h.name}
                maxLength={80}
                onChange={(e) => edit(i, { name: e.target.value })}
                className="w-56 rounded-md border border-rule bg-paper px-2 py-1 outline-none focus:border-ink"
              />
              <label className="flex items-center gap-2">
                <span className="text-ink-soft">van</span>
                <input
                  type="date"
                  aria-label={`Eerste dag van ${h.name || `vrije periode ${i + 1}`}`}
                  value={h.start}
                  onChange={(e) => e.target.value && edit(i, { start: e.target.value })}
                  className={dateInput}
                />
              </label>
              <label className="flex items-center gap-2">
                <span className="text-ink-soft">tot en met</span>
                <input
                  type="date"
                  aria-label={`Laatste dag van ${h.name || `vrije periode ${i + 1}`}`}
                  value={h.end}
                  onChange={(e) => e.target.value && edit(i, { end: e.target.value })}
                  className={dateInput}
                />
              </label>
              <select
                aria-label={`Dagdeel van ${h.name || `vrije periode ${i + 1}`}`}
                value={partOf(h) ?? ""}
                onChange={(e) => edit(i, { part: e.target.value === "" ? undefined : (e.target.value as DayPart) })}
                className="rounded-md border border-rule bg-paper px-2 py-1 outline-none focus:border-ink"
              >
                <option value="">de hele dag</option>
                <option value="voormiddag">alleen de voormiddag</option>
                <option value="namiddag">alleen de namiddag</option>
              </select>
              {h.start !== h.end && (
                <select
                  aria-label={`Weekdag van ${h.name || `vrije periode ${i + 1}`}`}
                  value={weekdaysOf(h)?.length === 1 ? String(weekdaysOf(h)![0]) : weekdaysOf(h) ? "meer" : ""}
                  onChange={(e) => e.target.value !== "meer" && edit(i, { weekdays: e.target.value === "" ? undefined : [Number(e.target.value)] })}
                  className="rounded-md border border-rule bg-paper px-2 py-1 outline-none focus:border-ink"
                  data-holiday-weekday
                >
                  <option value="">elke dag</option>
                  {data.grid.days.map((_, d) => (
                    <option key={d} value={String(d)}>
                      elke {weekdayNames[d] ?? data.grid.days[d]}
                    </option>
                  ))}
                  {(weekdaysOf(h)?.length ?? 0) > 1 && <option value="meer">{weekdaysLabel(weekdaysOf(h)!).replace(/^op /, "elke ")}</option>}
                </select>
              )}
              {data.classes.length > 1 && (
                <HolidayScope
                  holiday={h}
                  label={h.name || `vrije periode ${i + 1}`}
                  classes={data.classes}
                  onChange={(class_ids) => edit(i, { class_ids })}
                />
              )}
              <button
                type="button"
                onClick={() => setHolidays(holidays.filter((_, n) => n !== i))}
                aria-label={`${h.name || `Vrije periode ${i + 1}`} verwijderen`}
                className="font-medium text-alarm underline underline-offset-2"
              >
                Verwijderen
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {firstYear !== null &&
          [firstYear, firstYear + 1].map((year) => (
            <button
              key={year}
              type="button"
              onClick={() => setHolidays(mergeHolidays(holidays, flemishHolidays(year)))}
              className="font-medium underline underline-offset-2"
            >
              Schoolvakanties {year}-{year + 1} invullen
            </button>
          ))}
        {holidays.length < 100 && today && (
          <button
            type="button"
            onClick={() => {
              const now = new Date(today);
              const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
              setHolidays([...holidays, { name: "Vrije dag", start: day, end: day }]);
            }}
            className="font-medium underline underline-offset-2"
          >
            Vrije dag toevoegen
          </button>
        )}
        <button type="button" onClick={onImport} className="font-medium underline underline-offset-2">
          Plakken uit Excel
        </button>
      </div>
      {holidays.length > 0 && (
        <p className="text-sm text-ink-soft" data-holiday-summary>
          {holidays.length === 1 ? "1 vrije periode" : `${holidays.length} vrije periodes`}. De eerstvolgende:{" "}
          {(() => {
            const day = today ? new Date(today) : null;
            const iso = day ? `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}` : "";
            const next = holidaysOf(data.grid).find((h) => h.end >= iso);
            return next
              ? `${next.name || "vrij"} ${describePeriod(next)}${classesOf(next) ? `, voor ${scopeLabel(next, data.classes)}` : ""}.`
              : "geen meer in deze lijst.";
          })()}
        </p>
      )}
      <p className="max-w-3xl text-xs text-ink-soft">
        De schoolvakanties volgen de regels van de Vlaamse overheid voor het secundair onderwijs. Wijkt jouw school
        ervan af, pas de data dan hier aan.
      </p>
    </div>
  );
}

/** Voor wie een vrije periode geldt: de hele school of enkele klassen, per leerjaar te kiezen. */
function HolidayScope({
  holiday,
  label,
  classes,
  onChange,
}: {
  holiday: Holiday;
  label: string;
  classes: SchoolClass[];
  onChange: (classIds: string[] | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const chosen = new Set(classesOf(holiday) ?? []);
  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    // Alle klassen aangevinkt of geen enkele: dan geldt het voor de hele school.
    const list = classes.filter((c) => next.has(c.id)).map((c) => c.id);
    onChange(list.length === 0 || list.length === classes.length ? undefined : list);
  };
  const years = new Map<string, SchoolClass[]>();
  for (const c of classes) {
    const y = /^\s*(\d+)/.exec(c.name)?.[1] ?? "";
    years.set(y, [...(years.get(y) ?? []), c]);
  }
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`Voor wie ${label} geldt: ${scopeLabel(holiday, classes)}`}
        className={`rounded-md px-2 py-1 text-left ${chosen.size > 0 ? "bg-warn-bg font-medium" : "text-ink-soft underline underline-offset-2"}`}
        data-holiday-scope={chosen.size}
      >
        voor {scopeLabel(holiday, classes)}
      </button>
      {open && (
        <fieldset className="absolute top-full left-0 z-20 mt-1 w-[22rem] rounded-lg bg-paper p-3 shadow-[0_0_0_1px_var(--color-rule),0_12px_32px_rgba(0,25,94,0.12)]">
          <legend className="sr-only">Voor welke klassen {label} geldt</legend>
          <button type="button" onClick={() => onChange(undefined)} className="text-sm font-medium underline underline-offset-2">
            De hele school
          </button>
          <div className="mt-2 flex max-h-64 flex-col gap-2 overflow-y-auto">
            {[...years].map(([year, members]) => (
              <div key={year} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {year && members.length > 1 && (
                  <label className="flex items-center gap-1.5 font-medium">
                    <input
                      type="checkbox"
                      className="accent-ink"
                      checked={members.every((m) => chosen.has(m.id))}
                      onChange={(e) => toggle(members.map((m) => m.id), e.target.checked)}
                    />
                    {Number(year)}
                    {Number(year) === 1 || Number(year) === 8 || Number(year) >= 20 ? "ste" : "de"} jaar
                  </label>
                )}
                {members.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5">
                    <input type="checkbox" className="accent-ink" checked={chosen.has(c.id)} onChange={(e) => toggle([c.id], e.target.checked)} />
                    {c.name}
                  </label>
                ))}
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setOpen(false)} className="mt-3 rounded-md bg-ink px-3 py-1 text-sm font-medium text-paper">
            Klaar
          </button>
        </fieldset>
      )}
    </div>
  );
}

const allDays = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag"];

function GridSettings({ data, update, onImportHolidays }: { data: SchoolData; update: Update; onImportHolidays: () => void }) {
  const { days, periods, lunch_after } = data.grid;
  const staggered = data.grid.lunch_window !== undefined;
  const breaks = data.grid.breaks_after ?? [];
  const toggleBreak = (period: number) =>
    update((x) => {
      const current = x.grid.breaks_after ?? [];
      const next = current.includes(period) ? current.filter((p) => p !== period) : [...current, period].sort((a, b) => a - b);
      return { ...x, grid: { ...x.grid, breaks_after: next } };
    });

  return (
    <>
      <Toolbar title="Dagindeling" hint="Op welke dagen en lesuren er les is. Dit bepaalt de tijdslots van het rooster." />
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Lesdagen</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {allDays.map((d) => {
                const checked = days.includes(d);
                return (
                  <label key={d} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={checked && days.length === 1}
                      onChange={() =>
                        update((x) => {
                          const current = x.grid.days;
                          const next = allDays.filter((n) => (n === d ? !checked : current.includes(n)));
                          // Dagen met een eigen naam (uit een import) blijven staan.
                          return setDays(x, [...next, ...current.filter((n) => !allDays.includes(n))]);
                        })
                      }
                      className="accent-ink"
                    />
                    {d}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Lesuren</legend>
            <ol className="flex flex-col gap-1">
              {periods.map((p, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <span className="w-16 text-ink-soft">{ordinal(i + 1)} uur</span>
                  <input
                    aria-label={`Begin van lesuur ${i + 1}`}
                    value={p}
                    onChange={(e) =>
                      update((x) => ({
                        ...x,
                        grid: { ...x.grid, periods: x.grid.periods.map((v, n) => (n === i ? e.target.value : v)) },
                      }))
                    }
                    className="w-28 rounded-md border border-rule bg-paper px-2 py-1.5 outline-none focus:border-ink"
                  />
                  {i < periods.length - 1 &&
                    (i === lunch_after ? (
                      <span className="text-ink-soft">middagpauze erna</span>
                    ) : (
                      <label className="flex items-center gap-2 text-ink-soft">
                        <input
                          type="checkbox"
                          aria-label={`Pauze na lesuur ${i + 1}`}
                          checked={breaks.includes(i)}
                          onChange={() => toggleBreak(i)}
                          className="accent-ink"
                        />
                        pauze erna
                      </label>
                    ))}
                </li>
              ))}
            </ol>
            <div className="mt-3 flex gap-4 text-sm">
              {periods.length < 12 && (
                <button
                  type="button"
                  onClick={() => update((x) => setPeriods(x, [...x.grid.periods, `${x.grid.periods.length + 1}`]))}
                  className="font-medium underline underline-offset-2"
                >
                  Lesuur toevoegen
                </button>
              )}
              {periods.length > 1 && (
                <button
                  type="button"
                  onClick={() => update((x) => setPeriods(x, x.grid.periods.slice(0, -1)))}
                  className="font-medium text-alarm underline underline-offset-2"
                >
                  Laatste lesuur verwijderen
                </button>
              )}
            </div>
          </fieldset>

          <div className="flex flex-col gap-2" data-lunch-settings>
            <label className="flex items-center gap-3 text-sm font-semibold">
              Middagpauze
              <select
                aria-label="Middagpauze"
                value={staggered ? "verspringend" : (lunch_after ?? "")}
                onChange={(e) =>
                  update((x) => {
                    const { lunch_window: _window, ...grid } = x.grid;
                    void _window;
                    if (e.target.value === "verspringend") {
                      // Standaard de twee lesuren rond het midden van de dag.
                      const middle = Math.max(1, Math.ceil(x.grid.periods.length / 2) - 1);
                      return { ...x, grid: { ...grid, lunch_after: undefined, lunch_window: [middle, middle + 1].filter((p) => p < x.grid.periods.length) } };
                    }
                    return { ...x, grid: { ...grid, lunch_after: e.target.value === "" ? undefined : Number(e.target.value) } };
                  })
                }
                className="rounded-md border border-rule bg-paper px-2 py-1 font-normal"
              >
                <option value="">niet tonen</option>
                {periods.slice(0, -1).map((_, i) => (
                  <option key={i} value={i}>
                    na lesuur {i + 1}
                  </option>
                ))}
                <option value="verspringend">verspringend: niet iedereen tegelijk</option>
              </select>
            </label>
            {staggered && (
              <fieldset className="flex flex-col gap-2" data-lunch-window={lunchPeriods(data.grid).join(",")}>
                <legend className="text-sm text-ink-soft">
                  In welke lesuren kan de middagpauze vallen? Elke klas en elke leerkracht houdt elke dag een van die lesuren vrij om te eten. Dat
                  lesuur telt niet als springuur.
                </legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {periods.map((_, i) => (
                    <label key={i} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        aria-label={`Middagpauze kan in lesuur ${i + 1}`}
                        checked={(data.grid.lunch_window ?? []).includes(i)}
                        onChange={() => update((x) => ({ ...x, grid: toggleLunchPeriod(x.grid, i) }))}
                        className="accent-ink"
                      />
                      {ordinal(i + 1)} uur
                    </label>
                  ))}
                </div>
                {lunchPeriods(data.grid).length === 0 && (
                  <p className="text-sm text-alarm" role="status">
                    Kies minstens twee lesuren. Met één lesuur eet iedereen tegelijk: kies dan &ldquo;na lesuur …&rdquo;.
                  </p>
                )}
              </fieldset>
            )}
          </div>

          {usesCampuses(data) && (
            <div className="flex flex-col gap-2" data-campus-switch>
              <h3 className="text-sm font-semibold">Van campus wisselen</h3>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!!data.grid.campus_switch_in_break}
                  onChange={(e) => update((x) => ({ ...x, grid: { ...x.grid, campus_switch_in_break: e.target.checked } }))}
                  className="mt-1 accent-ink"
                />
                Een korte pauze is lang genoeg om van campus te wisselen
              </label>
              <p className="text-sm text-ink-soft">
                {data.grid.campus_switch_in_break
                  ? breaks.length > 0
                    ? "Een leerkracht of klas kan in de middagpauze, in een aangevinkte pauze of in een vrij lesuur naar een andere campus."
                    : "Vink hierboven bij de lesuren aan na welk uur er een pauze is. Zolang er geen staat, kan wisselen alleen in de middagpauze of in een vrij lesuur."
                  : "Een leerkracht of klas kan alleen in de middagpauze of in een vrij lesuur naar een andere campus. Twee lesuren direct na elkaar staan altijd op dezelfde campus."}
              </p>
            </div>
          )}

          {usesWeeks(data) && <WeekStart data={data} update={update} />}
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">Lesuren zonder les</h3>
          <p className="text-sm text-ink-soft">Klik de uren aan waarop de hele school vrij is, zoals woensdagnamiddag. Een klik op een dag of een lesuurnummer wisselt de hele rij.</p>
          <SlotGrid
            days={days}
            periods={periods}
            stateOf={(slot) => (data.grid.closed.some((s) => sameSlot(s, slot)) ? "gesloten" : "vrij")}
            onToggle={(slot) => update((x) => toggleClosed(x, slot))}
            cycle={["vrij", "gesloten"]}
            onToggleMany={(presses) => update((x) => presses.reduce(toggleClosed, x))}
          />
          <SlotLegend states={["vrij", "gesloten"]} />
        </div>
      </div>
      <div className="mt-8 border-t border-rule pt-6">
        <Holidays data={data} update={update} onImport={onImportHolidays} />
      </div>
    </>
  );
}
