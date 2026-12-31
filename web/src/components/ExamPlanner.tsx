"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveExamPlan } from "@/app/scholen/exam-actions";
import { examSheets } from "@/lib/daily-sheets";
import {
  examDutyIssues,
  examIssues,
  examRoomIssues,
  examRoomOf,
  examSeats,
  examsFromLessons,
  examStreaks,
  MAX_EXAMS,
  momentLabel,
  momentsBetween,
  planExamDuties,
  planExamRooms,
  planExams,
  sortedMoments,
  teacherExamDuties,
  teacherExams,
  type ExamDuty,
  type ExamPlan,
} from "@/lib/exams";
import { downloadBlob, fetchLogo, fileSlug } from "@/lib/export";
import { longDate, shortDate } from "@/lib/holidays";
import type { SchoolData } from "@/lib/school-schema";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  initial: ExamPlan;
  canEdit: boolean;
  myTeacherId: string | null;
};

const field = "rounded-md border border-rule bg-paper px-2 py-1 text-sm";
const newId = () => `e${Math.random().toString(36).slice(2, 10)}`;

export function ExamPlanner(props: Props) {
  const { organizationId, school, canEdit } = props;
  const router = useRouter();
  const [plan, setPlan] = useState<ExamPlan>(props.initial);
  const [saved, setSaved] = useState(() => JSON.stringify(props.initial));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [from, setFrom] = useState(() => sortedMoments(props.initial)[0]?.date ?? "");
  const [until, setUntil] = useState(() => sortedMoments(props.initial).at(-1)?.date ?? "");
  const [afternoons, setAfternoons] = useState(() => props.initial.moments.some((m) => m.part === "namiddag"));
  const [minHours, setMinHours] = useState(2);
  const [together, setTogether] = useState(true);
  const [newSubject, setNewSubject] = useState("");
  const [newClass, setNewClass] = useState("");

  const className = useMemo(() => new Map(school.classes.map((c) => [c.id, c.name])), [school.classes]);
  const moments = sortedMoments(plan);
  const issues = useMemo(() => examIssues(school, plan), [school, plan]);
  const streaks = examStreaks(school, plan);
  const dirty = JSON.stringify(plan) !== saved;
  const classesInPlan = school.classes.filter((c) => plan.exams.some((e) => e.classIds.includes(c.id)));
  const troubled = new Set(issues.filter((i) => !i.text.startsWith("Nog geen")).flatMap((i) => i.examIds));
  const classNames = (ids: string[]) => ids.map((c) => className.get(c) ?? "?").join(", ");

  const update = (next: ExamPlan) => {
    // Een toezicht hoort bij een klas die op dat moment examen heeft: verschuift het examen, dan valt het weg.
    const seats = new Set(examSeats(next).map((x) => `${x.momentId}#${x.classId}`));
    const fits = (x: { momentId: string; classId: string }) => seats.has(`${x.momentId}#${x.classId}`);
    setPlan({ ...next, ...(next.duties && { duties: next.duties.filter(fits) }), ...(next.rooms && { rooms: next.rooms.filter(fits) }) });
    setMessage(null);
  };
  const makeMoments = () => {
    const next = momentsBetween(school, from, until, afternoons, newId);
    if (next.length === 0) {
      setMessage({ ok: false, text: "Kies een eerste en een laatste dag met lesdagen ertussen." });
      return;
    }
    // Een moment dat al bestond, houdt zijn sleutel: de examens erop blijven staan.
    const old = new Map(plan.moments.map((m) => [`${m.date}#${m.part}`, m.id]));
    const merged = next.map((m) => ({ ...m, id: old.get(`${m.date}#${m.part}`) ?? m.id }));
    const ids = new Set(merged.map((m) => m.id));
    update({ ...plan, moments: merged, slots: plan.slots.filter((s) => ids.has(s.momentId)) });
  };
  const removeMoment = (id: string) => update({ ...plan, moments: plan.moments.filter((m) => m.id !== id), slots: plan.slots.filter((s) => s.momentId !== id) });
  const makeExams = () => {
    const exams = examsFromLessons(school, { minHours, together }, newId).slice(0, MAX_EXAMS);
    update({ ...plan, exams, slots: [] });
    setMessage({ ok: true, text: `${exams.length === 1 ? "1 examen" : `${exams.length} examens`} uit de lessentabel.` });
  };
  const addExam = () => {
    const subject = newSubject.trim();
    if (!subject || !newClass || plan.exams.length >= MAX_EXAMS) return;
    update({ ...plan, exams: [...plan.exams, { id: newId(), subject: subject.slice(0, 60), classIds: [newClass], hours: 0 }] });
    setNewSubject("");
  };
  const removeExam = (id: string) => update({ ...plan, exams: plan.exams.filter((e) => e.id !== id), slots: plan.slots.filter((s) => s.examId !== id) });
  const moveExam = (examId: string, momentId: string) => {
    const rest = plan.slots.filter((s) => s.examId !== examId);
    update({ ...plan, slots: momentId ? [...rest, { examId, momentId }] : rest });
  };
  const distribute = () => {
    const result = planExams(school, plan);
    update({ ...plan, slots: result.slots });
    setMessage(
      result.unplaced.length === 0
        ? { ok: true, text: `Alle ${result.slots.length} examens hebben een moment. Kijk ze na en bewaar.` }
        : { ok: false, text: `${result.unplaced.length === 1 ? "1 examen past" : `${result.unplaced.length} examens passen`} niet. Voeg dagen toe, neem de namiddagen erbij of laat twee examens per dag toe.` },
    );
  };
  const distributeDuties = (fresh: boolean) => {
    const result = planExamDuties(school, plan, fresh ? [] : (plan.duties ?? []));
    update({ ...plan, duties: result.duties });
    setMessage(
      result.open.length === 0
        ? { ok: true, text: `Elk examen heeft een toezichter (${result.duties.length} toezichten). Kijk ze na en bewaar.` }
        : { ok: false, text: `Voor ${result.open.length === 1 ? "1 klas" : `${result.open.length} klassen`} is er niemand vrij om toezicht te houden.` },
    );
  };
  const distributeRooms = (fresh: boolean) => {
    const result = planExamRooms(school, plan, fresh ? [] : (plan.rooms ?? []));
    update({ ...plan, rooms: result.rooms });
    setMessage(
      result.open.length === 0
        ? { ok: true, text: `Elke klas heeft een lokaal voor haar examens. Kijk ze na en bewaar.` }
        : { ok: false, text: `Voor ${result.open.length === 1 ? "1 klas" : `${result.open.length} klassen`} is er geen lokaal meer vrij.` },
    );
  };
  const setRoom = (momentId: string, classId: string, roomId: string) => {
    const rest = (plan.rooms ?? []).filter((r) => !(r.momentId === momentId && r.classId === classId));
    update({ ...plan, rooms: roomId ? [...rest, { momentId, classId, roomId }] : rest });
  };
  const setDuty = (momentId: string, classId: string, teacherId: string) => {
    const rest = (plan.duties ?? []).filter((d) => !(d.momentId === momentId && d.classId === classId));
    update({ ...plan, duties: teacherId ? [...rest, { momentId, classId, teacherId }] : rest });
  };
  const save = () =>
    startTransition(async () => {
      const result = await saveExamPlan(organizationId, plan);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setSaved(JSON.stringify(plan));
      setMessage({ ok: true, text: "Het examenrooster is bewaard." });
      router.refresh();
    });
  const exportExcel = async () => {
    const logo = await fetchLogo();
    const bytes = writeWorkbook(examSheets(school, plan, { title: `${plan.name} ${school.name}`, logo: logo && sheetLogo(logo) }));
    downloadBlob(`${fileSlug(school.name)}-examens.xlsx`, new Blob([bytes], { type: xlsxMime }));
  };

  const slotOf = new Map(plan.slots.map((s) => [s.examId, s.momentId]));
  const cell = (momentId: string, classId: string) => plan.exams.filter((e) => slotOf.get(e.id) === momentId && e.classIds.includes(classId));
  const mine = props.myTeacherId ? teacherExams(school, plan, props.myTeacherId) : [];
  const myDuties = props.myTeacherId ? teacherExamDuties(plan, props.myTeacherId) : [];
  const seats = examSeats(plan);
  const dutyAt = new Map((plan.duties ?? []).map((d): [string, ExamDuty] => [`${d.momentId}#${d.classId}`, d]));
  const dutyIssues = examDutyIssues(school, plan);
  const supervisors = school.teachers.filter((t) => !t.role || t.role === "leerkracht").sort((a, b) => a.name.localeCompare(b.name, "nl"));
  const teacherName = new Map(school.teachers.map((t) => [t.id, t.name]));
  const dutyMoments = moments.filter((m) => seats.some((x) => x.momentId === m.id));
  const dutyCount = new Map<string, number>();
  for (const d of plan.duties ?? []) dutyCount.set(d.teacherId, (dutyCount.get(d.teacherId) ?? 0) + 1);
  const tally = [...dutyCount].sort((a, b) => b[1] - a[1] || (teacherName.get(a[0]) ?? "").localeCompare(teacherName.get(b[0]) ?? "", "nl"));
  const openSeats = new Set(seats.filter((x) => !dutyAt.has(`${x.momentId}#${x.classId}`)).map((x) => `${x.momentId}#${x.classId}`)).size;
  const roomIssues = examRoomIssues(school, plan);
  const roomName = new Map(school.rooms.map((r) => [r.id, r.name]));
  const roomAt = (momentId: string, classId: string) => {
    const id = examRoomOf(plan, momentId, classId);
    return id ? (roomName.get(id) ?? null) : null;
  };
  const openRooms = new Set(seats.filter((x) => !examRoomOf(plan, x.momentId, x.classId)).map((x) => `${x.momentId}#${x.classId}`)).size;
  const hasRooms = (plan.rooms?.length ?? 0) > 0;
  const examsSorted = [...plan.exams].sort((a, b) => classNames(a.classIds).localeCompare(classNames(b.classIds), "nl") || a.subject.localeCompare(b.subject, "nl"));

  return (
    <div data-exams>
      <h1 className="text-3xl font-semibold tracking-tight">{plan.name || "Examens"}</h1>
      <p className="mt-2 max-w-prose text-ink-soft print:hidden">
        Kies de examenperiode en welke vakken een examen hebben. Roostr zet parallelle klassen van hetzelfde leerjaar voor
        hetzelfde vak op hetzelfde moment, geeft geen klas twee examens tegelijk of meer per dag dan je toelaat, en spreidt
        de examens zodat een klas zo weinig mogelijk dagen na elkaar examen heeft.
      </p>

      {props.myTeacherId && (
        <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="my-exams" data-my-exams={mine.length}>
          <h2 id="my-exams" className="text-lg font-semibold">
            Examens van jouw vakken
          </h2>
          {mine.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Er staan geen examens van jouw vakken in dit rooster.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {mine.map(({ moment, exam }) => (
                <li key={exam.id}>
                  <span className="font-medium">{momentLabel(moment)}</span>: {exam.subject} ({classNames(exam.classIds)})
                </li>
              ))}
            </ul>
          )}
          {myDuties.length > 0 && (
            <>
              <h3 className="mt-4 font-semibold">Jouw toezichten</h3>
              <ul className="mt-1 flex flex-col gap-1 text-sm" data-my-exam-duties={myDuties.length}>
                {myDuties.map(({ moment, classId }) => (
                  <li key={moment.id + classId}>
                    <span className="font-medium">{momentLabel(moment)}</span>: toezicht bij {className.get(classId) ?? "?"}
                    {roomAt(moment.id, classId) && <> in {roomAt(moment.id, classId)}</>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {canEdit && (
        <section className="mt-6 flex flex-col gap-5 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="exam-setup" data-exam-setup>
          <h2 id="exam-setup" className="text-lg font-semibold">
            Periode en examens
          </h2>
          <div className="flex flex-wrap items-end gap-4 text-sm">
            <label className="flex flex-col gap-1">
              <span className="font-medium">Naam</span>
              <input aria-label="Naam van het examenrooster" value={plan.name} maxLength={80} onChange={(e) => update({ ...plan, name: e.target.value })} className={`${field} w-56`} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">Eerste dag</span>
              <input type="date" aria-label="Eerste examendag" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium">Laatste dag</span>
              <input type="date" aria-label="Laatste examendag" value={until} onChange={(e) => setUntil(e.target.value)} className={field} />
            </label>
            <label className="flex items-center gap-2 pb-1.5">
              <input type="checkbox" checked={afternoons} onChange={(e) => setAfternoons(e.target.checked)} className="accent-ink" />
              Ook in de namiddag
            </label>
            <button type="button" onClick={makeMoments} disabled={!from || !until} className="rounded-md border border-ink px-3 py-1.5 font-medium disabled:opacity-50">
              Momenten maken
            </button>
          </div>
          {moments.length > 0 && (
            <div className="text-sm" data-exam-moments={moments.length}>
              <p>
                {moments.length} momenten, van {longDate(moments[0].date)} tot {longDate(moments.at(-1)!.date)}. Klik op een moment om het weg te laten.
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {moments.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => removeMoment(m.id)}
                      aria-label={`${momentLabel(m)} weglaten`}
                      className="rounded-md bg-mist px-2 py-0.5 text-xs hover:line-through"
                    >
                      {shortDate(m.date)} {m.part === "voormiddag" ? "vm" : "nm"}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <span className="font-medium">Per klas per dag</span>
            <select aria-label="Examens per klas per dag" value={plan.perDay} onChange={(e) => update({ ...plan, perDay: Number(e.target.value) })} className={field}>
              <option value={1}>hoogstens één examen</option>
              <option value={2}>hoogstens twee examens</option>
            </select>
          </label>

          <div className="flex flex-col gap-2 text-sm">
            <h3 className="font-semibold">Examens</h3>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">
                Vakken met minstens
                <select aria-label="Minimum lesuren voor een examen" value={minHours} onChange={(e) => setMinHours(Number(e.target.value))} className={field}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "lesuur" : "lesuren"}
                    </option>
                  ))}
                </select>
                per week
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} className="accent-ink" />
                Parallelle klassen samen
              </label>
              <button type="button" onClick={makeExams} className="rounded-md border border-ink px-3 py-1.5 font-medium">
                Examens uit de lessentabel
              </button>
            </div>
            {plan.exams.length === 0 ? (
              <p className="text-ink-soft">Nog geen examens. Haal ze uit de lessentabel of voeg ze toe.</p>
            ) : (
              <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                {examsSorted.map((e) => (
                  <li key={e.id} className="flex items-center gap-2" data-exam={`${e.subject} ${classNames(e.classIds)}`}>
                    <span className="flex-1">
                      {e.subject} <span className="text-ink-soft">({classNames(e.classIds)})</span>
                    </span>
                    <button type="button" onClick={() => removeExam(e.id)} aria-label={`Examen ${e.subject} voor ${classNames(e.classIds)} verwijderen`} className="text-xs font-medium text-alarm underline underline-offset-2">
                      weg
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Vak van een nieuw examen" placeholder="vak" value={newSubject} maxLength={60} onChange={(e) => setNewSubject(e.target.value)} className={`${field} w-40`} />
              <select aria-label="Klas van een nieuw examen" value={newClass} onChange={(e) => setNewClass(e.target.value)} className={field}>
                <option value="">klas…</option>
                {school.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button type="button" onClick={addExam} disabled={!newSubject.trim() || !newClass} className="font-medium underline underline-offset-2 disabled:opacity-50">
                Examen toevoegen
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={distribute} disabled={moments.length === 0 || plan.exams.length === 0} className="rounded-md border border-ink px-4 py-2 text-sm font-semibold disabled:opacity-50">
              Examens verdelen
            </button>
            <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:opacity-50">
              {pending ? "Bezig…" : "Examenrooster bewaren"}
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
        <ul className="mt-4 flex flex-col gap-1 rounded-xl border border-alarm/40 p-4 text-sm text-alarm print:hidden" data-exam-issues>
          {issues.map((i) => (
            <li key={i.text}>{i.text}</li>
          ))}
        </ul>
      )}

      {plan.slots.length > 0 && (
        <section className="mt-6" aria-labelledby="exam-overview" data-exam-overview>
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="exam-overview" className="text-lg font-semibold">
              Examenrooster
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
          <p className="mt-1 text-sm text-ink-soft print:hidden" data-exam-streaks>
            {streaks === 0 ? "Geen enkele klas heeft examens op twee dagen na elkaar." : `Samen hebben de klassen ${streaks} keer examens op twee dagen na elkaar.`}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-rule text-left">
                  <th className="py-1 pr-3 font-medium">Moment</th>
                  {classesInPlan.map((c) => (
                    <th key={c.id} className="py-1 pr-3 font-medium">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {moments.map((m) => (
                  <tr key={m.id} className={`border-b border-rule/60 align-top ${m.part === "voormiddag" ? "" : "text-ink-soft"}`} data-exam-moment={m.date + " " + m.part}>
                    <td className="whitespace-nowrap py-1 pr-3">
                      {shortDate(m.date)} {m.part === "voormiddag" ? "vm" : "nm"}
                    </td>
                    {classesInPlan.map((c) => (
                      <td key={c.id} className="py-1 pr-3" data-exam-cell={`${c.name} ${m.date} ${m.part}`}>
                        {cell(m.id, c.id).map((e) => (
                          <span key={e.id} className={`block ${troubled.has(e.id) ? "font-semibold text-alarm" : ""}`}>
                            {e.subject}
                          </span>
                        ))}
                        {roomAt(m.id, c.id) && <span className="block text-xs text-ink-soft">{roomAt(m.id, c.id)}</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {plan.slots.length > 0 && (canEdit || (plan.duties?.length ?? 0) > 0 || hasRooms) && (
        <section className="mt-6" aria-labelledby="exam-duties" data-exam-duties={plan.duties?.length ?? 0}>
          <h2 id="exam-duties" className="text-lg font-semibold">
            Toezichten en lokalen
          </h2>
          <p className="mt-1 max-w-prose text-sm text-ink-soft print:hidden">
            {canEdit
              ? "Elke klas die examen heeft, krijgt een toezichter en een lokaal. Roostr verdeelt de toezichten eerlijk over de leerkrachten, nooit twee klassen tegelijk, liefst niet twee dagdelen na elkaar en niet wanneer iemand niet op school is. Begeleiders en therapeuten doen niet mee. Een klas houdt liefst haar eigen lokaal; twee klassen samen in een groot lokaal kan met de hand."
              : "Wie bij welke klas toezicht houdt tijdens de examens, en in welk lokaal."}
          </p>
          {canEdit && (
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm print:hidden">
              <button type="button" onClick={() => distributeDuties(false)} className="rounded-md border border-ink px-4 py-2 font-semibold">
                Toezichten verdelen
              </button>
              {(plan.duties?.length ?? 0) > 0 && (
                <button type="button" onClick={() => distributeDuties(true)} className="font-medium underline underline-offset-2">
                  Alles opnieuw verdelen
                </button>
              )}
              <span className="text-ink-soft" data-open-duties={openSeats}>
                {openSeats === 0 ? "Elk examen heeft een toezichter." : `Nog ${openSeats === 1 ? "1 klas" : `${openSeats} klassen`} zonder toezichter.`}
              </span>
            </div>
          )}
          {canEdit && school.rooms.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-4 text-sm print:hidden">
              <button type="button" onClick={() => distributeRooms(false)} className="rounded-md border border-ink px-4 py-2 font-semibold">
                Lokalen verdelen
              </button>
              {hasRooms && (
                <button type="button" onClick={() => distributeRooms(true)} className="font-medium underline underline-offset-2">
                  Lokalen opnieuw verdelen
                </button>
              )}
              <span className="text-ink-soft" data-open-rooms={openRooms}>
                {openRooms === 0 ? "Elke klas heeft een lokaal." : `Nog ${openRooms === 1 ? "1 klas" : `${openRooms} klassen`} zonder lokaal.`}
              </span>
            </div>
          )}
          {roomIssues.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1 rounded-xl border border-alarm/40 p-4 text-sm text-alarm print:hidden" data-room-issues>
              {roomIssues.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
          {dutyIssues.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1 rounded-xl border border-alarm/40 p-4 text-sm text-alarm print:hidden" data-duty-issues>
              {dutyIssues.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-rule text-left">
                  <th className="py-1 pr-3 font-medium">Moment</th>
                  {classesInPlan.map((c) => (
                    <th key={c.id} className="py-1 pr-3 font-medium">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dutyMoments.map((m) => (
                  <tr key={m.id} className="border-b border-rule/60 align-top">
                    <td className="whitespace-nowrap py-1 pr-3">
                      {shortDate(m.date)} {m.part === "voormiddag" ? "vm" : "nm"}
                    </td>
                    {classesInPlan.map((c) => {
                      const hasExam = seats.some((x) => x.momentId === m.id && x.classId === c.id);
                      const duty = dutyAt.get(`${m.id}#${c.id}`);
                      return (
                        <td key={c.id} className="py-1 pr-3" data-duty-cell={`${c.name} ${m.date} ${m.part}`}>
                          {!hasExam ? null : canEdit ? (
                            <div className="flex flex-col gap-1">
                              <select
                                aria-label={`Toezicht ${c.name} ${momentLabel(m)}`}
                                value={duty?.teacherId ?? ""}
                                onChange={(e) => setDuty(m.id, c.id, e.target.value)}
                                className={`${field} max-w-40 print:border-0 print:p-0`}
                              >
                                <option value="">nog niemand</option>
                                {supervisors.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                              {school.rooms.length > 0 && (
                                <select
                                  aria-label={`Lokaal ${c.name} ${momentLabel(m)}`}
                                  value={examRoomOf(plan, m.id, c.id) ?? ""}
                                  onChange={(e) => setRoom(m.id, c.id, e.target.value)}
                                  className={`${field} max-w-40 text-xs print:border-0 print:p-0`}
                                >
                                  <option value="">geen lokaal</option>
                                  {school.rooms.map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          ) : (
                            <span>
                              {duty ? teacherName.get(duty.teacherId) : "nog niemand"}
                              {roomAt(m.id, c.id) && <span className="block text-xs text-ink-soft">{roomAt(m.id, c.id)}</span>}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canEdit && tally.length > 0 && (
            <details className="mt-3 text-sm print:hidden">
              <summary className="cursor-pointer font-medium">Toezichten per leerkracht</summary>
              <ul className="mt-2 grid gap-x-6 gap-y-0.5 sm:grid-cols-2 lg:grid-cols-3" data-duty-tally>
                {tally.map(([id, n]) => (
                  <li key={id}>
                    {teacherName.get(id)}: {n}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {canEdit && plan.slots.length > 0 && (
        <details className="mt-6 rounded-xl bg-paper p-6 print:hidden">
          <summary className="cursor-pointer text-sm font-semibold">Een examen verplaatsen</summary>
          <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            {examsSorted.map((e) => (
              <li key={e.id} className="flex items-center gap-2">
                <span className="flex-1">
                  {e.subject} <span className="text-ink-soft">({classNames(e.classIds)})</span>
                </span>
                <select aria-label={`Moment van ${e.subject} voor ${classNames(e.classIds)}`} value={slotOf.get(e.id) ?? ""} onChange={(ev) => moveExam(e.id, ev.target.value)} className={field}>
                  <option value="">nog geen moment</option>
                  {moments.map((m) => (
                    <option key={m.id} value={m.id}>
                      {shortDate(m.date)} {m.part}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
