"use client";

import { memo, useId, useMemo, useState } from "react";
import {
  classHours,
  commonSubjects,
  subjectPresets,
  copyClassTable,
  assignOpenLessons,
  copyToClasses,
  openLessonsOf,
  sameYearClasses,
  ordinal,
  yearOf,
  openPeriods,
  renameSubject,
  sameSubject,
  setCellHours,
  setCellHelper,
  setCellTeacher,
  splitNames,
  subjectTeachers,
  tableCell,
  tableSubjects,
  teacherLoads,
  usualHours,
} from "@/lib/lesson-table";
import { blankClass, blankTeacher, classOpenSlots, isSupportStaff, withoutTeacher } from "@/lib/school-edit";
import type { SchoolData } from "@/lib/school-schema";
import type { Lesson, SchoolClass, Teacher } from "@/lib/types";
import type { Update } from "./DataEditor";
import { LessonTablePaste } from "./LessonTablePaste";
import { lessonTableText } from "@/lib/lesson-table-paste";

const field = "rounded-md border border-rule bg-paper px-2 py-1.5 text-sm outline-none focus:border-ink";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * De lessentabel: vakken onder elkaar, klassen naast elkaar. In elk vak typ je de lesuren per week
 * en kies je de leerkracht. Bedoeld voor wie vanaf nul begint: klassen, vakken en leerkrachten
 * voeg je hier meteen toe, met meerdere namen tegelijk.
 */
export function LessonTable({ data, update, onShowList }: { data: SchoolData; update: Update; onShowList: (classId: string) => void }) {
  // Vakken die al een rij hebben maar nog geen les.
  const [extra, setExtra] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [pasting, setPasting] = useState(false);
  const subjects = useMemo(() => tableSubjects(data, extra), [data, extra]);
  const perClass = useMemo(() => classHours(data), [data]);
  const loads = useMemo(() => teacherLoads(data), [data]);
  // Achter elke naam in de keuzelijst: hoeveel lesuren de leerkracht nog te geven heeft volgens de opdracht.
  const roomKey = loads.map((l) => (l.target === null ? "" : l.target - l.hours)).join("|");
  const room = useMemo(() => {
    const left = roomKey.split("|");
    return new Map(data.teachers.map((t, i) => [t.id, left[i] === "" || left[i] === undefined ? "" : roomLabel(Number(left[i]))]));
    // De sleutel vat samen wat telt: zo hertekenen de vakken alleen als er iets aan verandert.
  }, [roomKey, data.teachers]);
  const open = openPeriods(data.grid);
  const unassigned = withoutTeacher(data).length;
  const subjectList = useId();

  const addClasses = (names: string[]) => {
    const fresh = names.filter((n) => !data.classes.some((c) => sameSubject(c.name, n))).map((n) => n.slice(0, 80));
    if (fresh.length > 0) update((d) => ({ ...d, classes: [...d.classes, ...fresh.map((n) => blankClass(n))] }));
    return added(fresh.length, names.length, "klas", "klassen");
  };
  const addTeachers = (names: string[]) => {
    const fresh = names.filter((n) => !data.teachers.some((t) => sameSubject(t.name, n))).map((n) => n.slice(0, 80));
    if (fresh.length > 0) update((d) => ({ ...d, teachers: [...d.teachers, ...fresh.map((n) => blankTeacher(n))] }));
    return added(fresh.length, names.length, "leerkracht", "leerkrachten");
  };
  const addSubjects = (names: string[]) => {
    const fresh = names.filter((n) => !subjects.some((s) => sameSubject(s, n))).map((n) => n.slice(0, 80));
    if (fresh.length > 0) setExtra((e) => [...e, ...fresh]);
    return added(fresh.length, names.length, "vak", "vakken");
  };

  const rename = (from: string, to: string) => {
    const name = to.trim().slice(0, 80);
    if (!name || name === from) return;
    if (subjects.some((s) => s !== from && sameSubject(s, name))) return setStatus(`Het vak ${name} staat er al.`);
    setExtra((e) => e.map((s) => (sameSubject(s, from) ? name : s)));
    update((d) => renameSubject(d, from, name));
  };

  const copy = (from: SchoolClass, to: SchoolClass, withTeachers: boolean) => {
    const { copied } = copyClassTable(data, from.id, to.id, withTeachers);
    setStatus(
      copied === 0
        ? `${to.name} heeft de vakken van ${from.name} al.`
        : `${plural(copied, "vak", "vakken")} van ${from.name} overgenomen voor ${to.name}.`,
    );
    if (copied > 0) update((d) => copyClassTable(d, from.id, to.id, withTeachers).data);
  };

  const spread = (from: SchoolClass) => {
    const targets = sameYearClasses(data.classes, from.id).map((c) => c.id);
    const result = copyToClasses(data, from.id, targets);
    if (result.copied === 0) return setStatus(`De andere klassen van het ${ordinal(yearOf(from.name) ?? "")} jaar hebben de vakken van ${from.name} al.`);
    const names = data.classes.filter((c) => result.classes.includes(c.id)).map((c) => c.name);
    setStatus(`Lesuren van ${from.name} overgenomen voor ${joinNames(names)}. Kies daar nog wie de vakken geeft.`);
    update((d) => copyToClasses(d, from.id, targets).data);
  };

  const assignOpen = (cls: SchoolClass, teacherId: string) => {
    const teacher = data.teachers.find((t) => t.id === teacherId);
    const { assigned } = assignOpenLessons(data, cls.id, teacherId);
    if (!teacher || assigned === 0) return;
    setStatus(`${teacher.name} geeft nu ${plural(assigned, "vak", "vakken")} meer in ${cls.name}.`);
    update((d) => assignOpenLessons(d, cls.id, teacherId).data);
  };

  const copyForExcel = async () => {
    try {
      await navigator.clipboard.writeText(lessonTableText(data));
      setStatus("De lessentabel staat klaar om te plakken. Klik in Excel in een lege cel en plak (Ctrl+V).");
    } catch {
      setStatus("Kopiëren lukte niet in deze browser. Probeer het in Chrome, Edge of Firefox.");
    }
  };

  return (
    <div data-lesson-table>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <QuickAdd label="Klassen toevoegen" placeholder="1A, 1B, 1C" onAdd={addClasses} onStatus={setStatus} />
        <QuickAdd label="Vakken toevoegen" placeholder="Nederlands, Wiskunde" onAdd={addSubjects} onStatus={setStatus} list={subjectList} />
        <QuickAdd label="Leerkrachten toevoegen" placeholder="Mevr. Peeters, Dhr. Janssens" onAdd={addTeachers} onStatus={setStatus} />
        <datalist id={subjectList}>
          {commonSubjects
            .filter((s) => !subjects.some((known) => sameSubject(known, s)))
            .map((s) => (
              <option key={s} value={s} />
            ))}
        </datalist>
      </div>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-h-5 text-sm text-ink-soft" role="status" data-table-status>
          {status || "Typ meerdere namen na elkaar, met een komma ertussen."}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {data.lessons.length > 0 && (
            <button type="button" onClick={copyForExcel} className="text-sm font-medium underline underline-offset-2">
              Kopieer de tabel voor Excel
            </button>
          )}
          <button type="button" onClick={() => setPasting(true)} className="text-sm font-medium underline underline-offset-2">
            Plak je tabel uit Excel
          </button>
        </div>
      </div>
      {pasting && (
        <LessonTablePaste
          data={data}
          extra={extra}
          update={update}
          onClose={() => setPasting(false)}
          onDone={(text) => {
            setStatus(text);
            setPasting(false);
          }}
        />
      )}

      {data.classes.length === 0 || subjects.length === 0 ? (
        <ol className="flex list-decimal flex-col gap-1.5 rounded-lg bg-mist py-5 pr-5 pl-9 text-sm leading-relaxed text-ink-soft" data-table-start>
          <li className={data.classes.length > 0 ? "line-through" : ""}>Typ hierboven je klassen, bijvoorbeeld 1A, 1B, 2A.</li>
          <li className={subjects.length > 0 ? "line-through" : ""}>
            Typ de vakken die de klassen krijgen, of begin met een lijst die je daarna aanpast:{" "}
            <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
              {subjectPresets.map((p) => (
                <button key={p.key} type="button" onClick={() => setStatus(addSubjects(p.subjects))} className="font-medium text-ink underline underline-offset-2" data-preset={p.key}>
                  {p.label}
                </button>
              ))}
            </span>
          </li>
          <li>Vul daarna per klas de lesuren per week in en kies wie het vak geeft. Een leerkracht kiezen mag ook later.</li>
        </ol>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-paper px-2 pb-2 text-left align-bottom text-xs font-medium text-ink-soft">Vak</th>
                  {data.classes.map((c) => (
                    <ClassHead key={c.id} schoolClass={c} classes={data.classes} hours={perClass.get(c.id) ?? 0} open={classOpenSlots(data, c)} onCopy={copy} hasLessons={(id) => (perClass.get(id) ?? 0) > 0}
                      spreadTo={(perClass.get(c.id) ?? 0) > 0 ? spreadTargets(data, c) : []} onSpread={spread}
                      openLessons={openLessonsOf(data, c.id).length} teachers={data.teachers} onAssignOpen={assignOpen} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {subjects.map((subject) => {
                  const first = subjectTeachers(data, subject).join(" ");
                  return (
                    <tr key={subject.toLocaleLowerCase("nl")} data-subject={subject}>
                      <th scope="row" className="sticky left-0 z-10 border-t border-rule bg-paper py-1 pr-2 text-left font-normal">
                        <SubjectName subject={subject} onRename={rename} />
                      </th>
                      {data.classes.map((c) => {
                        const cell = tableCell(data, subject, c.id);
                        return (
                          <Cell
                            key={c.id}
                            subject={subject}
                            classId={c.id}
                            className={c.name}
                            lesson={cell.own}
                            hours={cell.hours}
                            note={cell.note}
                            usual={cell.own ? null : usualHours(data, subject)}
                            teachers={data.teachers}
                            room={room}
                            first={first}
                            update={update}
                            onShowList={onShowList}
                          />
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {unassigned > 0 && (
            <p className="mt-4 rounded-md bg-warn-bg px-3 py-2 text-sm" data-unassigned={unassigned}>
              {plural(unassigned, "lesopdracht heeft", "lesopdrachten hebben")} nog geen leerkracht. Roostr geeft ze wel een plaats in het rooster.
            </p>
          )}
          {data.teachers.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-medium text-ink-soft">
                Lesuren per leerkracht{loads.some((l) => l.target !== null) ? ", tegenover de opdracht" : ""}
              </h3>
              <ul className="mt-1.5 flex flex-wrap gap-1.5" data-teacher-hours>
                {loads.map((l) => (
                  <li
                    key={l.id}
                    data-load={l.state ?? undefined}
                    title={
                      l.state === "over"
                        ? `${l.hours - (l.target ?? 0)} lesuren meer dan de opdracht`
                        : l.state === "under"
                          ? `Nog ${(l.target ?? 0) - l.hours} lesuren te geven`
                          : undefined
                    }
                    className={`rounded-full px-2.5 py-0.5 text-xs ${
                      l.state === "over" ? "bg-alarm-bg text-alarm" : l.state === "ok" ? "bg-good-bg text-good" : "bg-mist"
                    }`}
                  >
                    {l.name || "Zonder naam"}{" "}
                    <span className="font-semibold">
                      {l.hours}
                      {l.target !== null && ` van ${l.target}`}
                    </span>
                  </li>
                ))}
              </ul>
              {!loads.some((l) => l.target !== null) && (
                <p className="mt-1.5 text-xs text-ink-soft">Vul bij Leerkrachten de opdracht in, dan zie je hier wie nog uren te geven heeft.</p>
              )}
            </div>
          )}
          <p className="mt-4 text-xs leading-relaxed text-ink-soft">
            Een week telt {open} lesuren waarop er les kan zijn. Vakken die twee klassen samen volgen, keuzevakken in een cluster en
            lessen om de twee weken stel je in bij de lijst.
          </p>
        </>
      )}
    </div>
  );
}

/** "nog 4 u", "vol" of "2 u te veel", tegenover de opdracht. */
const roomLabel = (left: number): string => (left > 0 ? ` (nog ${left} u)` : left === 0 ? " (vol)" : ` (${-left} u te veel)`);

function added(count: number, asked: number, one: string, many: string): string {
  const known = asked - count;
  if (count === 0) return known === 1 ? `Die ${one} staat er al.` : `Die ${many} staan er al.`;
  return `${plural(count, one, many)} toegevoegd${known > 0 ? `, ${known} stond${known === 1 ? "" : "en"} er al` : ""}.`;
}

/** Eén of meer namen tegelijk toevoegen: typ ze na elkaar met een komma, of plak een kolom uit Excel. */
export function QuickAdd({ label, placeholder, onAdd, onStatus, list }: {
  label: string;
  placeholder: string;
  onAdd: (names: string[]) => string;
  onStatus: (text: string) => void;
  list?: string;
}) {
  const [text, setText] = useState("");
  const submit = () => {
    const names = splitNames(text);
    if (names.length === 0) return;
    onStatus(onAdd(names));
    setText("");
  };
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-ink-soft">
        {label}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          // Een geplakte kolom uit Excel: elke lijn een naam.
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (!/[\n\t]/.test(pasted.trim())) return;
            e.preventDefault();
            setText((text ? `${text}, ` : "") + splitNames(pasted).join(", "));
          }}
          placeholder={placeholder}
          list={list}
          className={`${field} w-full font-normal text-ink`}
        />
      </label>
      <button type="submit" disabled={splitNames(text).length === 0} className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-40">
        Voeg toe
      </button>
    </form>
  );
}

/** "1B", "1B en 1C", "1B, 1C en 1D". */
function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} en ${names[names.length - 1]}`;
}

/** De klassen van hetzelfde jaar waar het kopiëren van deze klas iets zou toevoegen. */
function spreadTargets(data: SchoolData, from: SchoolClass): SchoolClass[] {
  return sameYearClasses(data.classes, from.id).filter((c) => copyClassTable(data, from.id, c.id, false).copied > 0);
}

function ClassHead({ schoolClass, classes, hours, open, onCopy, hasLessons, spreadTo, onSpread, openLessons, teachers, onAssignOpen }: {
  schoolClass: SchoolClass;
  classes: SchoolClass[];
  hours: number;
  open: number;
  onCopy: (from: SchoolClass, to: SchoolClass, withTeachers: boolean) => void;
  hasLessons: (id: string) => boolean;
  spreadTo: SchoolClass[];
  onSpread: (from: SchoolClass) => void;
  /** Hoeveel vakken van deze klas nog geen leerkracht hebben. */
  openLessons: number;
  teachers: Teacher[];
  onAssignOpen: (cls: SchoolClass, teacherId: string) => void;
}) {
  const others = classes.filter((c) => c.id !== schoolClass.id && hasLessons(c.id));
  const copy = (value: string) => {
    const [mode, fromId] = value.split(":");
    const from = classes.find((c) => c.id === fromId);
    if (from) onCopy(from, schoolClass, mode === "alles");
  };
  return (
    <th className="min-w-36 px-1 pb-2 text-left align-bottom font-normal" data-class={schoolClass.name}>
      <span className="block px-1 text-sm font-semibold">{schoolClass.name || "Zonder naam"}</span>
      <span className={`block px-1 text-xs ${hours > open ? "font-semibold text-alarm" : "text-ink-soft"}`} data-class-hours>
        {hours} van {open} u
      </span>
      {others.length > 0 && (
        <select
          aria-label={`Vakken voor ${schoolClass.name} overnemen van een andere klas`}
          value=""
          onChange={(e) => copy(e.target.value)}
          className="mt-1 w-full rounded-md border border-rule bg-paper px-1 py-0.5 text-xs text-ink-soft"
        >
          <option value="">Overnemen van…</option>
          <optgroup label="Alleen de lesuren">
            {others.map((c) => (
              <option key={c.id} value={`uren:${c.id}`}>
                {c.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Lesuren en leerkrachten">
            {others.map((c) => (
              <option key={c.id} value={`alles:${c.id}`}>
                {c.name} met leerkrachten
              </option>
            ))}
          </optgroup>
        </select>
      )}
      {spreadTo.length > 0 && (
        <button
          type="button"
          onClick={() => onSpread(schoolClass)}
          aria-label={`Lesuren van ${schoolClass.name} kopiëren naar de andere klassen van het ${ordinal(yearOf(schoolClass.name) ?? "")} jaar`}
          title={`Dezelfde vakken en lesuren voor ${joinNames(spreadTo.map((c) => c.name))}. Vakken die een klas al heeft, blijven zoals ze zijn.`}
          className="mt-1 block w-full rounded-md px-1 py-0.5 text-left text-xs font-medium text-ink underline underline-offset-2 hover:bg-mist"
          data-spread
        >
          Ook voor {spreadTo.length <= 2 ? joinNames(spreadTo.map((c) => c.name)) : `${spreadTo[0].name} en ${spreadTo.length - 1} andere`}
        </button>
      )}
      {openLessons > 1 && teachers.length > 0 && (
        <select
          aria-label={`Alle vakken zonder leerkracht van ${schoolClass.name} geven aan`}
          title="Voor een klastitularis die de meeste vakken van de klas geeft. Vakken met een leerkracht blijven zoals ze zijn."
          value=""
          onChange={(e) => e.target.value && onAssignOpen(schoolClass, e.target.value)}
          className="mt-1 w-full rounded-md border border-rule bg-paper px-1 py-0.5 text-xs text-ink-soft"
          data-assign-open={openLessons}
        >
          <option value="">{openLessons} open vakken geven aan…</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name || "Zonder naam"}
            </option>
          ))}
        </select>
      )}
    </th>
  );
}

function SubjectName({ subject, onRename }: { subject: string; onRename: (from: string, to: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label={`Naam van het vak ${subject}`}
      value={draft ?? subject}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) onRename(subject, draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
      className="w-52 rounded-md border border-transparent bg-transparent px-2 py-1.5 font-medium outline-none hover:border-rule focus:border-ink"
    />
  );
}

const Cell = memo(function Cell({ subject, classId, className, lesson, hours, note, usual, teachers, room, first, update, onShowList }: {
  subject: string;
  classId: string;
  className: string;
  /** De gewone lesopdracht van dit vak voor deze klas, als die er is. */
  lesson: Lesson | null;
  hours: number;
  /** Gevuld als het vak hier niet aan te passen is. */
  note: string | null;
  /** Hoeveel lesuren dit vak in andere klassen meestal heeft. */
  usual: number | null;
  teachers: Teacher[];
  /** Per leerkracht wat er achter de naam komt: hoeveel lesuren er nog bij kunnen volgens de opdracht. */
  room: Map<string, string>;
  /** De leerkrachten die dit vak al geven, met een spatie ertussen. */
  first: string;
  update: Update;
  onShowList: (classId: string) => void;
}) {
  // Wat er in het urenvak getypt staat zolang het nog geen geldig getal is.
  const [draft, setDraft] = useState<string | null>(null);
  if (note) {
    return (
      <td className="border-t border-rule px-1 py-1 align-top" data-cell={`${subject}|${className}`}>
        <button
          type="button"
          onClick={() => onShowList(classId)}
          title="Dit vak staat anders ingesteld. Pas het aan in de lijst."
          className="w-full rounded-md px-2 py-1.5 text-left hover:bg-mist"
        >
          <span className="font-medium">{hours} u</span>
          <span className="block text-xs text-ink-soft">{note}</span>
        </button>
      </td>
    );
  }
  const teacherId = lesson?.teacher_ids[0] ?? "";
  const helperId = lesson?.teacher_ids[1] ?? "";
  const known = first ? first.split(" ") : [];
  const already = teachers.filter((t) => known.includes(t.id));
  const rest = teachers.filter((t) => !known.includes(t.id));
  const option = (t: Teacher) => (
    <option key={t.id} value={t.id}>
      {t.name || "Zonder naam"}
      {/* Alleen in de open lijst: in het vak zelf staat gewoon de naam. */}
      {t.id === teacherId ? "" : (room.get(t.id) ?? "")}
    </option>
  );
  return (
    <td className="border-t border-rule px-1 py-1 align-top" data-cell={`${subject}|${className}`}>
      <div className="flex items-center gap-1">
        <input
          aria-label={`Lesuren ${subject} voor ${className}`}
          type="number"
          min={0}
          max={40}
          value={draft ?? (lesson ? lesson.hours : "")}
          placeholder={usual ? String(usual) : "0"}
          onChange={(e) => {
            const n = Number.parseInt(e.target.value, 10);
            setDraft(e.target.value);
            // Een leeg vak is nog geen nul: pas bij het verlaten verdwijnt de les.
            if (Number.isFinite(n) && n >= 1) update((d) => setCellHours(d, subject, classId, n));
          }}
          onBlur={() => {
            if (draft !== null) {
              const n = Number.parseInt(draft, 10);
              if (!Number.isFinite(n) || n < 1) update((d) => setCellHours(d, subject, classId, 0));
            }
            setDraft(null);
          }}
          className="w-12 rounded-md border border-transparent bg-transparent px-1.5 py-1.5 text-right font-medium outline-none placeholder:font-normal placeholder:text-ink-soft/50 hover:border-rule focus:border-ink focus:bg-paper"
        />
        <select
          aria-label={`Leerkracht ${subject} voor ${className}`}
          value={teacherId}
          onChange={(e) => update((d) => setCellTeacher(d, subject, classId, e.target.value || null, usual ?? 1))}
          className={`min-w-0 flex-1 rounded-md border border-transparent px-1 py-1.5 text-xs outline-none hover:border-rule focus:border-ink ${
            lesson && !teacherId ? "bg-warn-bg" : "bg-transparent"
          } ${lesson ? "" : "text-ink-soft"}`}
        >
          <option value="">{lesson ? "nog geen leerkracht" : "leerkracht"}</option>
          {already.length > 0 && rest.length > 0 ? (
            <>
              <optgroup label="Geeft dit vak al">{already.map(option)}</optgroup>
              <optgroup label="Andere leerkrachten">{rest.map(option)}</optgroup>
            </>
          ) : (
            teachers.map(option)
          )}
        </select>
      </div>
      {(helperId || teachers.some(isSupportStaff)) && lesson && (
        <select
          aria-label={`Begeleider ${subject} voor ${className}`}
          value={helperId}
          disabled={!teacherId}
          title={teacherId ? "Een tweede volwassene in de klas, zoals een begeleider of therapeut." : "Kies eerst wie het vak geeft."}
          onChange={(e) => update((d) => setCellHelper(d, subject, classId, e.target.value || null))}
          className={`mt-0.5 ml-[3.25rem] w-[calc(100%-3.25rem)] rounded-md border border-transparent bg-transparent px-1 py-1 text-xs outline-none hover:border-rule focus:border-ink disabled:opacity-50 ${
            helperId ? "" : "text-ink-soft"
          }`}
          data-helper
        >
          <option value="">+ begeleider</option>
          <optgroup label="Begeleiders en therapeuten">{teachers.filter((t) => isSupportStaff(t) && t.id !== teacherId).map(option)}</optgroup>
          <optgroup label="Andere">{teachers.filter((t) => !isSupportStaff(t) && t.id !== teacherId).map(option)}</optgroup>
        </select>
      )}
    </td>
  );
});
