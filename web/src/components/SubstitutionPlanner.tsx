"use client";

import Link from "next/link";
import { substitutionSheets } from "@/lib/daily-sheets";
import { downloadBlob, fetchLogo, fileSlug } from "@/lib/export";
import { sheetLogo } from "@/lib/workbook";
import { writeWorkbook, xlsxMime } from "@/lib/xlsx-write";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { addTeacher } from "@/app/scholen/actions";
import { endAbsence, extendAbsence, fillSubstitutionDays, saveSubstitutionDay, startInterim } from "@/app/scholen/substitution-actions";
import type { Activity } from "@/lib/activities";
import { createScreenLink, disableScreenLink } from "@/app/scholen/screen-actions";
import { longDate, shortDate } from "@/lib/holidays";
import { ordinal } from "@/lib/lesson-table";
import type { SchoolData } from "@/lib/school-schema";
import type { CarePlan } from "@/lib/care";
import { meetingBusy, standbyOn, type MeetingPlan } from "@/lib/meetings";
import { absentVisits, visitBusy, visitHours, type StagePlan } from "@/lib/stages";
import { breakName, type DutyPlan } from "@/lib/duties";
import { moveOptions, moveText, roomChanges, roomOnly, type MoveOption } from "@/lib/lesson-moves";
import {
  absencePartLabels,
  affectedCovers,
  affectedDuties,
  coverBusy,
  coverSubstituteCandidates,
  relevantCoverSubstitutions,
  affectedLessons,
  careOn,
  dutySubstituteCandidates,
  relevantDutySubstitutions,
  candidatesFor,
  relevantSubstitutions,
  substitutionClashes,
  substitutionKindLabels,
  taskFor,
  suggestSubstitutions,
  lessonsOn,
  withMoves,
  withInterim,
  RECENT_WEEKS,
  type AffectedLesson,
  type TallyRow,
  type WeekDaySummary,
  type MineItem,
  type Substitution,
  type SubstitutionDay,
  type SubstitutionKind,
} from "@/lib/substitutions";
import type { DayPart, Placement } from "@/lib/types";

export type { MineItem };

type Props = {
  organizationId: string;
  school: SchoolData & { name: string };
  placements: Placement[];
  published: { name: string } | null;
  date: string;
  today: string;
  isSchoolDay: boolean;
  prev: string;
  next: string;
  initial: SubstitutionDay;
  dutyPlan: DutyPlan;
  canEdit: boolean;
  // Kan de server mails versturen? Dan kan de roostermaker de vervangers verwittigen.
  mailEnabled: boolean;
  myTeacherId: string | null;
  mine: MineItem[];
  // Hoe vaak elke leerkracht de voorbije weken al iets overnam (voor een eerlijke keuze).
  recent: Record<string, number>;
  // Wat elke leerkracht dit schooljaar overnam, en vanaf welke dag dat telt.
  tally: TallyRow[];
  yearStart: string;
  // De begeleiding van leerlingen, alleen voor wie vervangingen regelt (anders null).
  carePlan: CarePlan | null;
  // Overleg: wie dan vergadert, krijgt geen vervanging voorgesteld.
  meetingPlan?: MeetingPlan | null;
  // Stagebezoeken: wie dan op bezoek is, krijgt geen vervanging voorgesteld.
  stagePlan?: StagePlan | null;
  // De lesdagen van deze week met het aantal afwezigen en wat nog open is.
  week: WeekDaySummary[];
  // De geheime link voor het scherm in de leraarskamer (alleen voor wie vervangingen regelt).
  screenToken: string | null;
  // Uitstappen en andere activiteiten op deze dag, en wie ze begeleidt.
  activities: Activity[];
  companions: { teacherId: string; part: DayPart | null; note: string }[];
  // Wie ook op latere (bewaarde) lesdagen afwezig staat, met de laatste van die dagen.
  later?: Record<string, string>;
  // Mag deze gebruiker een nieuwe leerkracht (een interim) aan de gegevens toevoegen?
  canAddTeacher?: boolean;
};

const field = "rounded-md border border-rule bg-paper px-2.5 py-1.5 text-sm";
// De keuze "Een nieuwe leerkracht…" in de lijst voor de interim.
const NEW_TEACHER = "__nieuw";
const keyOf = (s: { lessonId: string; period: number } | AffectedLesson) =>
  "lesson" in s ? `${s.lesson.id}@${s.period}` : `${s.lessonId}@${s.period}`;

export function SubstitutionPlanner(props: Props) {
  const { organizationId, school, published, date, today, canEdit } = props;
  const router = useRouter();
  const [day, setDay] = useState<SubstitutionDay>(props.initial);
  // Het rooster van vandaag met de verschoven lessen op hun nieuwe uur.
  const placements = useMemo(() => withMoves(school, props.placements, date, day.moves), [school, props.placements, date, day.moves]);
  const [saved, setSaved] = useState(() => JSON.stringify(props.initial));
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [notify, setNotify] = useState(true);
  const [extending, setExtending] = useState<string | null>(null);
  const [until, setUntil] = useState("");
  const [interim, setInterim] = useState("");
  const [interimName, setInterimName] = useState("");

  const teacherName = useMemo(() => new Map(school.teachers.map((t) => [t.id, t.name])), [school.teachers]);
  const className = useMemo(() => new Map(school.classes.map((c) => [c.id, c.name])), [school.classes]);
  const roomName = useMemo(() => new Map(school.rooms.map((r) => [r.id, r.name])), [school.rooms]);
  const lessonById = useMemo(() => new Map(school.lessons.map((l) => [l.id, l])), [school.lessons]);
  const name = (id: string | null) => (id ? (teacherName.get(id) ?? "?") : "");
  const classesOf = (ids: string[]) => ids.map((c) => className.get(c) ?? "?").join(", ");
  const periodName = (p: number) => `${ordinal(String(p + 1))} lesuur (${school.grid.periods[p] ?? ""})`;

  const affected = useMemo(() => affectedLessons(school, placements, date, day.absences), [school, placements, date, day.absences]);
  const decisions = useMemo(() => new Map(relevantSubstitutions(affected, day.substitutions).map((s) => [keyOf(s), s])), [affected, day.substitutions]);
  const clashes = useMemo(() => substitutionClashes(school, placements, date, day), [school, placements, date, day]);
  const duties = useMemo(() => affectedDuties(school, props.dutyPlan, date, day.absences), [school, props.dutyPlan, date, day.absences]);
  const dutyDecisions = relevantDutySubstitutions(duties, day.duties);
  const dutyDecision = (postId: string, after: number) => dutyDecisions.find((d) => d.postId === postId && d.after === after) ?? null;
  const decideDuty = (postId: string, after: number, value: string) => {
    const rest = (day.duties ?? []).filter((d) => !(d.postId === postId && d.after === after));
    update({ ...day, duties: value === "" ? rest : [...rest, { postId, after, substituteId: value === "-" ? null : value }] });
  };
  const covers = useMemo(() => affectedCovers(school, placements, props.dutyPlan, date, day.absences), [school, placements, props.dutyPlan, date, day.absences]);
  const coverDecisions = relevantCoverSubstitutions(covers, day.covers);
  const coverDecision = (classId: string, period: number) => coverDecisions.find((c) => c.classId === classId && c.period === period) ?? null;
  const decideCover = (classId: string, period: number, value: string) => {
    const rest = (day.covers ?? []).filter((c) => !(c.classId === classId && c.period === period));
    update({ ...day, covers: value === "" ? rest : [...rest, { classId, period, substituteId: value === "-" ? null : value }] });
  };
  const dirty = JSON.stringify(day) !== saved;
  const recent = useMemo(() => new Map(Object.entries(props.recent)), [props.recent]);
  const care = useMemo(() => careOn(school, props.carePlan, date, day.absences, props.stagePlan ?? null), [school, props.carePlan, date, day.absences, props.stagePlan]);
  const stageAway = useMemo(() => absentVisits(school, props.stagePlan ?? null, date, day.absences), [school, props.stagePlan, date, day.absences]);
  const standby = useMemo(() => standbyOn(school, props.meetingPlan ?? null, date), [school, props.meetingPlan, date]);
  const busy = useMemo(
    () => new Set([...care.busy, ...meetingBusy(school, props.meetingPlan ?? null, date), ...visitBusy(props.stagePlan ?? null, date), ...coverBusy(school, placements, props.dutyPlan, date, day)]),
    [care.busy, school, props.meetingPlan, props.stagePlan, date, placements, props.dutyPlan, day],
  );
  const open =
    affected.filter((a) => !decisions.has(keyOf(a))).length +
    duties.filter((d) => !dutyDecision(d.post.id, d.after)).length +
    covers.filter((c) => !coverDecision(c.classId, c.period)).length;

  const leave = (e: React.MouseEvent) => {
    if (dirty && !window.confirm("Je wijzigingen voor deze dag zijn nog niet bewaard. Toch verdergaan?")) e.preventDefault();
  };
  const goTo = (value: string) => {
    if (!value || value === date) return;
    if (dirty && !window.confirm("Je wijzigingen voor deze dag zijn nog niet bewaard. Toch verdergaan?")) return;
    router.push(`/scholen/${organizationId}/vervangingen?datum=${value}`);
  };

  const update = (next: SubstitutionDay) => {
    setDay(next);
    setMessage(null);
  };
  const addAbsence = (teacherId: string) => {
    if (!teacherId || day.absences.some((a) => a.teacherId === teacherId)) return;
    update({ ...day, absences: [...day.absences, { teacherId, part: null, note: "" }] });
  };
  const changeAbsence = (teacherId: string, change: { part?: DayPart | null; note?: string }) =>
    update({ ...day, absences: day.absences.map((a) => (a.teacherId === teacherId ? { ...a, ...change } : a)) });
  // Wie een activiteit begeleidt en nog niet afwezig staat: in één klik afwezig melden, met de activiteit als opmerking.
  const missingCompanions = props.companions.filter((c) => !day.absences.some((a) => a.teacherId === c.teacherId));
  const addCompanions = () => update({ ...day, absences: [...day.absences, ...missingCompanions.map((c) => ({ teacherId: c.teacherId, part: c.part, note: c.note }))] });
  const removeAbsence = (teacherId: string) => update({ ...day, absences: day.absences.filter((a) => a.teacherId !== teacherId) });

  const decide = (a: AffectedLesson, change: Partial<Substitution> | null) => {
    const key = keyOf(a);
    const rest = day.substitutions.filter((s) => keyOf(s) !== key);
    if (change === null) return update({ ...day, substitutions: rest });
    const current = decisions.get(key) ?? { lessonId: a.lesson.id, period: a.period, kind: "vervanger" as const, substituteId: null, note: "" };
    const merged = { ...current, ...change };
    if (merged.kind === "vervalt") merged.substituteId = null;
    update({ ...day, substitutions: [...rest, merged] });
  };

  const moves = day.moves ?? [];
  const options = useMemo(() => (canEdit ? moveOptions(school, props.placements, date, day, busy) : []), [canEdit, school, props.placements, date, day, busy]);
  const addMove = (o: MoveOption) => {
    // De les van de afwezige op het nieuwe uur valt dan weg voor deze klas.
    const replaced = new Set(o.replaces.map((r) => `${r.lessonId}@${r.period}`));
    const rest = day.substitutions.filter((x) => !replaced.has(keyOf(x)));
    const dropped = o.replaces.map((r) => ({ lessonId: r.lessonId, period: r.period, kind: "vervalt" as const, substituteId: null, note: "" }));
    update({ ...day, substitutions: [...rest, ...dropped], moves: [...moves, o.move] });
  };
  // Een ruil gaat altijd als geheel terug: de andere les ook.
  const removeMove = (index: number) => {
    const m = moves[index];
    update({ ...day, moves: moves.filter((x, i) => i !== index && !(m.swap && x.lessonId === m.swap && x.swap === m.lessonId && x.from === m.to)) });
  };

  // Een lokaal dat vandaag niet beschikbaar is: per les een ander, vrij lokaal.
  const [closedRoom, setClosedRoom] = useState("");
  const usedRooms = useMemo(() => {
    const ids = new Set(lessonsOn(school, props.placements, date).map((x) => x.placement.room_id));
    return school.rooms.filter((r) => ids.has(r.id)).sort((a, b) => a.name.localeCompare(b.name, "nl", { numeric: true }));
  }, [school, props.placements, date]);
  const changes = useMemo(() => (closedRoom ? roomChanges(school, props.placements, date, day, closedRoom) : []), [closedRoom, school, props.placements, date, day]);
  const setRoomFor = (lessonId: string, period: number, roomId: string) => {
    const rest = moves.filter((m) => !(roomOnly(m) && m.lessonId === lessonId && m.from === period));
    update({ ...day, moves: roomId ? [...rest, { lessonId, from: period, to: period, roomId }] : rest });
  };
  const fillRooms = () => {
    let next = moves;
    for (const c of changes) {
      if (c.chosen || c.rooms.length === 0) continue;
      next = [...next, { lessonId: c.lessonId, from: c.period, to: c.period, roomId: c.rooms[0] }];
    }
    update({ ...day, moves: next });
  };

  const planInterim = (teacherId: string, note: string) =>
    startTransition(async () => {
      // Een nieuwe interim komt eerst bij de leerkrachten in de gegevens.
      let interimId = interim;
      let local = school;
      let who = name(interim);
      if (interim === NEW_TEACHER) {
        const added = await addTeacher(organizationId, interimName);
        if (!added.ok || !added.id) {
          setMessage({ ok: false, text: added.ok ? "Die leerkracht kon niet toegevoegd worden." : added.error });
          return;
        }
        interimId = added.id;
        who = interimName.trim().replace(/\s+/g, " ");
        if (!school.teachers.some((t) => t.id === interimId)) local = { ...school, teachers: [...school.teachers, { id: interimId, name: who, unavailable: [], wishes: [] }] };
        else who = name(interimId);
      }
      const result = await startInterim(organizationId, date, { teacherId, note, interimId }, until);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      // Vandaag regelt het scherm zelf (nog niet bewaard); de volgende dagen staan al klaar.
      const here = withInterim(local, props.placements, date, day, { teacherId, note }, interimId, props.dutyPlan, care.busy);
      setDay(here.day);
      const days = result.days ?? [];
      const open = here.open + (result.open ?? 0);
      setExtending(null);
      setMessage({
        ok: true,
        text: `${who} is interim voor ${name(teacherId)}${days.length > 0 ? ` tot en met ${longDate(days.at(-1)!)} (nog ${days.length === 1 ? "1 lesdag" : `${days.length} lesdagen`})` : ""}.${
          result.limited ? " Meer dagen in één keer kan niet: plan de rest later." : ""
        }${open > 0 ? ` ${open === 1 ? "1 les of toezicht kan" : `${open} lessen of toezichten kunnen`} ${who} niet overnemen: die staan nog open.` : ""} Bewaar deze dag nog.`,
      });
      router.refresh();
    });
  const backFrom = (teacherId: string) =>
    startTransition(async () => {
      const result = await endAbsence(organizationId, date, teacherId);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      setDay({ ...day, absences: day.absences.filter((a) => a.teacherId !== teacherId) });
      const n = result.days?.length ?? 0;
      setMessage({
        ok: true,
        text: `${name(teacherId)} staat niet meer afwezig${n > 0 ? `, ook niet op ${n === 1 ? "1 latere lesdag" : `${n} latere lesdagen`}` : ""}. Bewaar deze dag nog.`,
      });
      router.refresh();
    });

  const extend = (teacherId: string, note: string) =>
    startTransition(async () => {
      const result = await extendAbsence(organizationId, date, { teacherId, note }, until);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      const days = result.days ?? [];
      setExtending(null);
      setMessage({
        ok: true,
        text: `${name(teacherId)} staat ook afwezig op ${days.length === 1 ? "1 lesdag" : `${days.length} lesdagen`}, tot en met ${longDate(days.at(-1)!)}.${
          result.limited ? " Meer dagen in één keer kan niet: meld de rest later." : ""
        } Regel hun lessen per dag met Volgende lesdag.${dirty ? " Vergeet deze dag niet te bewaren." : ""}`,
      });
      router.refresh();
    });

  // De lesdagen van deze week (vandaag of later) met nog iets open: die kan Roostr in één keer aanvullen.
  const liveWeek = props.week.map((d) => (d.date === date ? { ...d, absent: day.absences.length, openLessons: open, openDuties: 0 } : d));
  const fillable = liveWeek.filter((d) => d.school && d.date >= today && d.absent > 0 && d.openLessons + d.openDuties > 0);
  const fillWeek = () =>
    startTransition(async () => {
      const result = await fillSubstitutionDays(
        organizationId,
        fillable.map((d) => d.date),
        props.mailEnabled && notify,
      );
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      const days = result.days ?? [];
      const here = days.find((d) => d.date === date);
      if (here) {
        setDay(here.day);
        setSaved(JSON.stringify(here.day));
      }
      const filled = days.reduce((n, d) => n + d.filled, 0);
      const left = days.reduce((n, d) => n + d.open, 0);
      const changed = days.filter((d) => d.filled > 0).length;
      const mailed = result.mailed ?? 0;
      setMessage({
        ok: left === 0,
        text:
          filled === 0
            ? "Er was niemand vrij om nog iets over te nemen."
            : `${filled === 1 ? "1 les of toezicht" : `${filled} lessen en toezichten`} ingevuld en bewaard op ${changed === 1 ? "1 dag" : `${changed} dagen`}.${
                left > 0 ? ` Nog ${left} open: daar is niemand vrij, kies opvang of laat de les vervallen.` : ""
              }${mailed === 1 ? " 1 vervanger krijgt een mail." : mailed > 1 ? ` ${mailed} vervangers krijgen een mail.` : ""}`,
      });
      router.refresh();
    });

  const save = () =>
    startTransition(async () => {
      const result = await saveSubstitutionDay(organizationId, date, day, props.mailEnabled && notify);
      if (!result.ok) {
        setMessage({ ok: false, text: result.error });
        return;
      }
      const clean = {
        absences: day.absences,
        substitutions: relevantSubstitutions(affected, day.substitutions),
        duties: relevantDutySubstitutions(duties, day.duties),
        covers: relevantCoverSubstitutions(covers, day.covers),
        moves: result.moves ?? [],
      };
      setDay(clean);
      setSaved(JSON.stringify(clean));
      const mailed = result.mailed ?? 0;
      setMessage({
        ok: true,
        text: `De vervangingen zijn bewaard.${mailed === 1 ? " 1 vervanger krijgt een mail." : mailed > 1 ? ` ${mailed} vervangers krijgen een mail.` : ""}`,
      });
      router.refresh();
    });

  const absentIds = new Set(day.absences.map((a) => a.teacherId));
  const present = school.teachers.filter((t) => !absentIds.has(t.id)).sort((a, b) => a.name.localeCompare(b.name, "nl"));

  const exportExcel = async () => {
    const logo = await fetchLogo();
    const sheets = substitutionSheets(school, placements, date, day, props.dutyPlan, { title: `Vervangingen ${school.name}`, logo: logo && sheetLogo(logo) });
    downloadBlob(`${fileSlug(school.name)}-vervangingen-${date}.xlsx`, new Blob([writeWorkbook(sheets)], { type: xlsxMime }));
  };

  return (
    <div data-substitutions data-date={date}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Vervangingen</h1>
          <p className="mt-1 text-lg first-letter:uppercase" data-day-title>
            {longDate(date)}
            {date === today && <span className="ml-2 text-base text-ink-soft print:hidden">(vandaag)</span>}
          </p>
        </div>
        <nav className="flex flex-wrap items-center gap-2 text-sm print:hidden" aria-label="Dag kiezen">
          <Link href={`?datum=${props.prev}`} onClick={leave} className="rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist">
            Vorige lesdag
          </Link>
          {date !== today && (
            <Link href={`?datum=${today}`} onClick={leave} className="rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist">
              Vandaag
            </Link>
          )}
          <Link href={`?datum=${props.next}`} onClick={leave} className="rounded-lg px-3 py-1.5 font-medium shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-mist">
            Volgende lesdag
          </Link>
          <label className="flex items-center gap-2">
            <span className="sr-only">Datum</span>
            <input type="date" value={date} onChange={(e) => goTo(e.target.value)} className={field} aria-label="Datum" />
          </label>
        </nav>
      </div>

      {published && props.week.length > 0 && (
        <WeekStrip week={liveWeek} date={date} today={today} onLeave={leave} />
      )}
      {published && canEdit && fillable.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm print:hidden" data-fill-week={fillable.length}>
          <button
            type="button"
            onClick={fillWeek}
            disabled={pending || dirty}
            className="rounded-md border border-ink px-3 py-1.5 font-medium disabled:opacity-50"
          >
            {fillable.length === 1 ? "Die dag aanvullen" : `Deze week aanvullen (${fillable.length} dagen)`}
          </button>
          <span className="text-ink-soft">
            {dirty
              ? "Bewaar eerst deze dag."
              : "Roostr kiest voor elke open les en elk open toezicht de best passende collega, eerlijk gespreid over de dagen, en bewaart meteen. Wat al geregeld is, blijft."}
          </span>
        </div>
      )}

      {published && props.isSchoolDay && props.activities.length > 0 && (
        <section className="mt-6 rounded-xl border border-rule bg-paper p-4 text-sm print:hidden" aria-label="Activiteiten op deze dag" data-day-activities={props.activities.length}>
          <ul className="flex flex-col gap-1">
            {props.activities.map((a) => (
              <li key={a.id}>
                <span className="font-semibold">{a.name}</span>
                {a.part && <span className="text-ink-soft"> ({a.part})</span>}
                {a.classIds.length > 0 && <>: {classesOf(a.classIds)} {a.classIds.length === 1 ? "gaat" : "gaan"} mee, hun lessen vallen weg</>}
                {a.teacherIds.length > 0 && <>. Begeleiding: {a.teacherIds.map((t) => name(t)).join(", ")}</>}.
              </li>
            ))}
          </ul>
          {canEdit && missingCompanions.length > 0 && (
            <button type="button" onClick={addCompanions} className="mt-3 rounded-md border border-ink px-3 py-1.5 font-medium">
              {missingCompanions.length === 1 ? `${name(missingCompanions[0].teacherId)} afwezig melden` : `De ${missingCompanions.length} begeleiders afwezig melden`}
            </button>
          )}
        </section>
      )}

      {props.myTeacherId && <Mine items={props.mine} name={name} classesOf={classesOf} lessonById={lessonById} periodName={periodName} organizationId={organizationId} />}

      {!published ? (
        <p className="mt-8 max-w-prose rounded-xl bg-paper p-6" data-no-published>
          Er is nog geen gepubliceerd rooster. Vervangingen gaan over de lessen van het gepubliceerde rooster:{" "}
          <Link href={`/scholen/${organizationId}`} className="font-medium underline underline-offset-2">
            publiceer eerst een rooster
          </Link>
          .
        </p>
      ) : !props.isSchoolDay ? (
        <p className="mt-8 rounded-xl bg-paper p-6" data-no-school>
          Op deze dag is er geen les.
        </p>
      ) : (
        <>
          <section className="mt-8 rounded-xl bg-paper p-6 print:mt-4 print:p-0" aria-labelledby="absent-title">
            <h2 id="absent-title" className="text-lg font-semibold">
              Afwezig
            </h2>
            {day.absences.length === 0 && (
              <p className="mt-2 text-sm text-ink-soft">{canEdit ? "Niemand. Kies hieronder wie er afwezig is." : "Niemand is afwezig."}</p>
            )}
            <ul className="mt-3 flex flex-col gap-2">
              {day.absences.map((a) => (
                <li key={a.teacherId} className="flex flex-wrap items-center gap-3 rounded-lg bg-mist px-3 py-2 print:bg-transparent print:p-0" data-absent={name(a.teacherId)}>
                  <span className="min-w-32 font-medium">
                    {name(a.teacherId)}
                    {a.self && (
                      <span className="ml-2 text-xs font-normal text-ink-soft" data-self-reported>
                        zelf gemeld
                      </span>
                    )}
                    {a.interimId && (
                      <span className="ml-2 text-xs font-normal text-ink-soft" data-interim={name(a.interimId)}>
                        interim: {name(a.interimId)}
                      </span>
                    )}
                  </span>
                  {canEdit ? (
                    <>
                      <select
                        value={a.part ?? "dag"}
                        onChange={(e) => changeAbsence(a.teacherId, { part: e.target.value === "dag" ? null : (e.target.value as DayPart) })}
                        className={`${field} print:hidden`}
                        aria-label={`Wanneer ${name(a.teacherId)} afwezig is`}
                      >
                        {(["dag", "voormiddag", "namiddag"] as const).map((p) => (
                          <option key={p} value={p}>
                            {absencePartLabels[p]}
                          </option>
                        ))}
                      </select>
                      <input
                        value={a.note}
                        maxLength={200}
                        onChange={(e) => changeAbsence(a.teacherId, { note: e.target.value })}
                        placeholder="Opmerking (bv. nascholing, uitstap)"
                        className={`${field} min-w-56 flex-1 print:hidden`}
                        aria-label={`Opmerking bij de afwezigheid van ${name(a.teacherId)}`}
                      />
                      <span className="hidden text-sm print:inline">
                        {absencePartLabels[a.part ?? "dag"]}
                        {a.note && `: ${a.note}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeAbsence(a.teacherId)}
                        className="text-sm font-medium underline underline-offset-2 print:hidden"
                        aria-label={`${name(a.teacherId)} is toch aanwezig`}
                      >
                        Toch aanwezig
                      </button>
                      {extending === a.teacherId ? (
                        <span className="flex flex-wrap items-center gap-2 text-sm print:hidden">
                          <label className="flex items-center gap-2">
                            tot en met
                            <input
                              type="date"
                              value={until}
                              min={props.next}
                              onChange={(e) => setUntil(e.target.value)}
                              className={field}
                              aria-label={`${name(a.teacherId)} afwezig tot en met`}
                            />
                          </label>
                          <label className="flex items-center gap-2">
                            interim
                            <select
                              value={interim}
                              onChange={(e) => setInterim(e.target.value)}
                              className={field}
                              aria-label={`Interim voor ${name(a.teacherId)}`}
                            >
                              <option value="">Geen interim</option>
                              {present.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                              {props.canAddTeacher && <option value={NEW_TEACHER}>Een nieuwe leerkracht…</option>}
                            </select>
                          </label>
                          {interim === NEW_TEACHER && (
                            <input
                              value={interimName}
                              maxLength={80}
                              onChange={(e) => setInterimName(e.target.value)}
                              placeholder="Naam van de interim"
                              className={field}
                              aria-label="Naam van de interim"
                            />
                          )}
                          <button
                            type="button"
                            disabled={!until || pending || (interim === NEW_TEACHER && !interimName.trim())}
                            onClick={() => (interim ? planInterim(a.teacherId, a.note) : extend(a.teacherId, a.note))}
                            className="rounded-lg bg-ink px-3 py-1.5 font-medium text-paper disabled:opacity-60"
                          >
                            {interim ? "Interim inplannen" : "Ook die dagen afwezig melden"}
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setExtending(a.teacherId);
                            setUntil("");
                            setInterim("");
                            setInterimName("");
                          }}
                          className="text-sm font-medium underline underline-offset-2 print:hidden"
                        >
                          Meerdere dagen of interim
                        </button>
                      )}
                      {props.later?.[a.teacherId] && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => backFrom(a.teacherId)}
                          className="text-sm font-medium underline underline-offset-2 print:hidden"
                          title={`Staat nu afwezig tot en met ${longDate(props.later[a.teacherId])}`}
                        >
                          Terug vanaf deze dag
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-sm text-ink-soft">
                      {absencePartLabels[a.part ?? "dag"]}
                      {a.note && `: ${a.note}`}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {canEdit && present.length > 0 && (
              <label className="mt-4 flex flex-wrap items-center gap-3 text-sm print:hidden">
                <span className="font-medium">Afwezig melden</span>
                <select value="" onChange={(e) => addAbsence(e.target.value)} className={field} aria-label="Afwezige leerkracht toevoegen" data-add-absent>
                  <option value="">Kies een leerkracht…</option>
                  {present.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>

          {day.absences.length > 0 && (
            <section className="mt-6 rounded-xl bg-paper p-6 print:mt-6 print:p-0" aria-labelledby="lessons-title">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="lessons-title" className="text-lg font-semibold">
                  Lessen zonder leerkracht
                </h2>
                {affected.length > 0 && (
                  <p className="text-sm text-ink-soft print:hidden" data-open-count={open}>
                    {open === 0 ? "Alles is geregeld." : `Nog ${open} te regelen.`}
                  </p>
                )}
              </div>
              {affected.length === 0 ? (
                <p className="mt-2 text-sm text-ink-soft">Op deze dag vallen er geen lessen weg.</p>
              ) : (
                <>
                  {canEdit && open > 0 && (
                    <button
                      type="button"
                      onClick={() => update(suggestSubstitutions(school, placements, date, day, recent, props.dutyPlan, busy, standby))}
                      className="mt-3 rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)] print:hidden"
                      data-suggest
                    >
                      Vul de beste vervangers in
                    </button>
                  )}
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-rule text-ink-soft">
                          <th className="py-2 pr-3 font-medium">Lesuur</th>
                          <th className="py-2 pr-3 font-medium">Klas</th>
                          <th className="py-2 pr-3 font-medium">Vak</th>
                          <th className="py-2 pr-3 font-medium">Lokaal</th>
                          <th className="py-2 pr-3 font-medium">Afwezig</th>
                          <th className="py-2 font-medium">Wat gebeurt er</th>
                        </tr>
                      </thead>
                      <tbody>
                        {affected.map((a) => (
                          <Row
                            key={keyOf(a)}
                            affected={a}
                            decision={decisions.get(keyOf(a)) ?? null}
                            clash={clashes.get(keyOf(a)) ?? null}
                            canEdit={canEdit}
                            periodName={periodName(a.period)}
                            classes={classesOf(a.lesson.class_ids)}
                            room={roomName.get(a.roomId) ?? ""}
                            name={name}
                            candidates={canEdit ? candidatesFor(school, placements, date, a, day.absences, day.substitutions.filter((s) => keyOf(s) !== keyOf(a)), recent, busy, standby) : []}
                            onDecide={(change) => decide(a, change)}
                            task={taskFor(day, a.lesson.id, a.period)}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}

          {(moves.length > 0 || options.length > 0) && (
            <section className="mt-6 rounded-xl bg-paper p-6 print:mt-6 print:p-0" aria-labelledby="moves-title" data-moves={moves.length}>
              <h2 id="moves-title" className="text-lg font-semibold">
                Lessen verschuiven
              </h2>
              <p className="mt-1 text-sm text-ink-soft">
                Valt er een lesuur weg midden op de dag, dan kan het eerste of laatste lesuur van de klas naar dat uur. De klas begint dan later of is
                vroeger klaar. Alleen voor deze dag; de leerkracht krijgt bericht. Lesuren die leerkrachten onderling ruilden, staan hier ook.
              </p>
              {moves.length > 0 && (
                <ul className="mt-3 flex flex-col gap-2 text-sm">
                  {moves.map((m, i) => (
                    <li key={`${m.lessonId}@${m.from}`} className="flex flex-wrap items-center gap-3" data-move={moveText(school, m)} data-swapped={m.swap ? "" : undefined}>
                      <span className="font-medium">{moveText(school, m)}</span>
                      {canEdit && (
                        <button type="button" onClick={() => removeMove(i)} className="text-ink-soft underline underline-offset-2 hover:text-ink print:hidden">
                          Terugzetten
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {options.length > 0 && (
                <div className="mt-4 print:hidden">
                  <h3 className="text-sm font-semibold">Kan schuiven</h3>
                  <ul className="mt-2 flex flex-col gap-2 text-sm">
                    {options.map((o) => (
                      <li key={`${o.move.lessonId}@${o.move.from}>${o.move.to}`} className="flex flex-wrap items-center gap-3" data-move-option={moveText(school, o.move)}>
                        <span>
                          <span className="font-medium">{moveText(school, o.move)}</span>
                          <span className="text-ink-soft">: {o.gain}.</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => addMove(o)}
                          className="rounded-lg px-3 py-1 font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]"
                          aria-label={`Verschuiven: ${moveText(school, o.move)}`}
                        >
                          Verschuiven
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {canEdit && usedRooms.length > 0 && (
            <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="room-closed-title" data-room-closed={closedRoom || undefined}>
              <h2 id="room-closed-title" className="text-lg font-semibold">
                Lokaal niet beschikbaar
              </h2>
              <p className="mt-1 text-sm text-ink-soft">Is een lokaal vandaag bezet of buiten gebruik? Kies het, en geef elke les die er staat een ander, vrij lokaal.</p>
              <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span>Welk lokaal is vandaag niet beschikbaar?</span>
                <select value={closedRoom} onChange={(e) => setClosedRoom(e.target.value)} className={field}>
                  <option value="">Kies een lokaal…</option>
                  {usedRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              {closedRoom && changes.length === 0 && <p className="mt-3 text-sm text-ink-soft">Er staan vandaag geen lessen meer in dit lokaal.</p>}
              {changes.length > 0 && (
                <>
                  <ul className="mt-3 flex flex-col gap-2 text-sm">
                    {changes.map((c) => {
                      const label = `${c.subject} ${classesOf(c.classIds)}, ${periodName(c.period)}`;
                      return (
                        <li key={`${c.lessonId}@${c.period}`} className="flex flex-wrap items-center gap-3" data-room-change={label}>
                          <span className="min-w-[16rem] font-medium">{label}</span>
                          {c.rooms.length === 0 && !c.chosen ? (
                            <span className="text-alarm">Geen lokaal vrij op dat uur.</span>
                          ) : (
                            <select value={c.chosen ?? ""} onChange={(e) => setRoomFor(c.lessonId, c.period, e.target.value)} className={field} aria-label={`Lokaal voor ${label}`}>
                              <option value="">Nog niet gekozen</option>
                              {[...(c.chosen && !c.rooms.includes(c.chosen) ? [c.chosen] : []), ...c.rooms].map((id) => (
                                <option key={id} value={id}>
                                  {roomName.get(id) ?? id}
                                </option>
                              ))}
                            </select>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {changes.some((c) => !c.chosen && c.rooms.length > 0) && (
                    <button type="button" onClick={fillRooms} className="mt-3 rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]" data-room-fill>
                      Kies overal het best passende vrije lokaal
                    </button>
                  )}
                </>
              )}
            </section>
          )}

          {duties.length > 0 && (
            <section className="mt-6 rounded-xl bg-paper p-6 print:mt-6 print:p-0" aria-labelledby="duties-title" data-affected-duties={duties.length}>
              <h2 id="duties-title" className="text-lg font-semibold">
                Toezichten zonder toezichthouder
              </h2>
              <table className="mt-4 w-full min-w-[36rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-rule text-ink-soft">
                    <th className="py-2 pr-3 font-medium">Pauze</th>
                    <th className="py-2 pr-3 font-medium">Plaats</th>
                    <th className="py-2 pr-3 font-medium">Afwezig</th>
                    <th className="py-2 font-medium">Wie neemt over</th>
                  </tr>
                </thead>
                <tbody>
                  {duties.map((d) => {
                    const decision = dutyDecision(d.post.id, d.after);
                    const value = decision ? (decision.substituteId ?? "-") : "";
                    const label = `${d.post.name}, ${breakName(school.grid, d.after).toLowerCase()}`;
                    const candidates = canEdit ? dutySubstituteCandidates(school, placements, props.dutyPlan, date, d, day) : [];
                    const missing = decision?.substituteId && !candidates.some((x) => x.teacher.id === decision.substituteId);
                    return (
                      <tr key={`${d.post.id}@${d.after}`} className="border-b border-rule align-top" data-affected-duty={label} data-decided={decision ? "ja" : ""}>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{breakName(school.grid, d.after)}</td>
                        <td className="py-2.5 pr-3 font-medium">{d.post.name}</td>
                        <td className="py-2.5 pr-3">
                          {d.absent.map(name).join(", ")}
                          {d.present.length > 0 && <span className="text-ink-soft"> ({d.present.map(name).join(", ")} is er wel)</span>}
                        </td>
                        <td className="py-2.5">
                          {canEdit && (
                            <select
                              value={value}
                              onChange={(e) => decideDuty(d.post.id, d.after, e.target.value)}
                              className={`${field} max-w-[22rem] print:hidden`}
                              aria-label={`Wie neemt het toezicht over: ${label}`}
                            >
                              <option value="">Nog niet geregeld</option>
                              <option value="-">Niemand nodig</option>
                              {missing && <option value={decision!.substituteId!}>{name(decision!.substituteId)}</option>}
                              {candidates.map((x) => (
                                <option key={x.teacher.id} value={x.teacher.id}>
                                  {x.teacher.id === value ? x.teacher.name : `${x.teacher.name}: ${x.reasons.join(", ")}`}
                                </option>
                              ))}
                            </select>
                          )}
                          <span className={canEdit ? "hidden print:inline" : ""} data-summary>
                            {decision ? (decision.substituteId ? `${name(decision.substituteId)} neemt over` : "Niemand nodig") : "Nog niet geregeld"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {covers.length > 0 && (
            <section className="mt-6 rounded-xl bg-paper p-6 print:mt-6 print:p-0" aria-labelledby="covers-title" data-affected-covers={covers.length}>
              <h2 id="covers-title" className="text-lg font-semibold">
                Opvang bij springuren zonder iemand
              </h2>
              <p className="mt-1 text-sm text-ink-soft">Deze klassen hebben een springuur en wie hen zou opvangen, is afwezig.</p>
              <table className="mt-4 w-full min-w-[36rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-rule text-ink-soft">
                    <th className="py-2 pr-3 font-medium">Lesuur</th>
                    <th className="py-2 pr-3 font-medium">Klas</th>
                    <th className="py-2 pr-3 font-medium">Afwezig</th>
                    <th className="py-2 font-medium">Wie neemt over</th>
                  </tr>
                </thead>
                <tbody>
                  {covers.map((c) => {
                    const decision = coverDecision(c.classId, c.period);
                    const value = decision ? (decision.substituteId ?? "-") : "";
                    const label = `${className.get(c.classId) ?? "?"}, ${periodName(c.period)}`;
                    const candidates = canEdit ? coverSubstituteCandidates(school, placements, props.dutyPlan, date, c, day) : [];
                    const missing = decision?.substituteId && !candidates.some((x) => x.teacher.id === decision.substituteId);
                    return (
                      <tr key={`${c.classId}@${c.period}`} className="border-b border-rule align-top" data-affected-cover={label} data-decided={decision ? "ja" : ""}>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{periodName(c.period)}</td>
                        <td className="py-2.5 pr-3 font-medium">{className.get(c.classId) ?? "?"}</td>
                        <td className="py-2.5 pr-3">{name(c.absent)}</td>
                        <td className="py-2.5">
                          {canEdit && (
                            <select
                              value={value}
                              onChange={(e) => decideCover(c.classId, c.period, e.target.value)}
                              className={`${field} max-w-[22rem] print:hidden`}
                              aria-label={`Wie neemt de opvang over: ${label}`}
                            >
                              <option value="">Nog niet geregeld</option>
                              <option value="-">Niemand nodig</option>
                              {missing && <option value={decision!.substituteId!}>{name(decision!.substituteId)}</option>}
                              {candidates.map((x) => (
                                <option key={x.teacher.id} value={x.teacher.id}>
                                  {x.teacher.id === value ? x.teacher.name : `${x.teacher.name}: ${x.reasons.join(", ")}`}
                                </option>
                              ))}
                            </select>
                          )}
                          <span className={canEdit ? "hidden print:inline" : ""} data-summary>
                            {decision ? (decision.substituteId ? `${name(decision.substituteId)} neemt over` : "Niemand nodig") : "Nog niet geregeld"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}

          {care.cancelled.length > 0 && (
            <section className="mt-6 rounded-xl bg-paper p-6 print:mt-6 print:p-0" aria-labelledby="care-title" data-cancelled-care={care.cancelled.length}>
              <h2 id="care-title" className="text-lg font-semibold">
                Begeleiding die vervalt
              </h2>
              <p className="mt-1 text-sm text-ink-soft">De begeleider is dan vrij; de leerling blijft in de klas of is op stage.</p>
              <ul className="mt-3 flex flex-col gap-1 text-sm">
                {care.cancelled.map(({ item, slot, why }) => (
                  <li key={`${item.id}-${slot.period}`} data-cancelled-care-item={item.label}>
                    <span className="font-medium">{periodName(slot.period)}</span>: {item.label} uit {item.classIds.map((c) => className.get(c) ?? "?").join(", ")} bij {name(item.staffId)} ({why})
                  </li>
                ))}
              </ul>
            </section>
          )}

          {stageAway.length > 0 && (
            <section className="mt-6 rounded-xl bg-paper p-6 print:mt-6 print:p-0" aria-labelledby="stage-title" data-absent-visits={stageAway.length}>
              <h2 id="stage-title" className="text-lg font-semibold">
                Stagebezoeken die niet doorgaan
              </h2>
              <p className="mt-1 text-sm text-ink-soft print:hidden">
                Verzet ze bij{" "}
                <Link href={`/scholen/${organizationId}/stages`} className="font-medium underline underline-offset-2">
                  Stages
                </Link>{" "}
                (bewaar eerst de vervangingen).
              </p>
              <ul className="mt-3 flex flex-col gap-1 text-sm">
                {stageAway.map(({ visit, placement }) => (
                  <li key={visit.id}>
                    <span className="font-medium">{visitHours(visit)}</span>: {name(visit.teacherId)} bij {placement.place}
                    {placement.town ? `, ${placement.town}` : ""} ({className.get(placement.classId) ?? "?"})
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-4 print:hidden">
            {canEdit && (
              <button type="button" onClick={save} disabled={pending || !dirty} className="rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
                {pending ? "Bezig met bewaren…" : "Vervangingen bewaren"}
              </button>
            )}
            {day.absences.length > 0 && (
              <button type="button" onClick={() => window.print()} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
                Afdrukken
              </button>
            )}
            {day.absences.length > 0 && (
              <button type="button" onClick={exportExcel} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
                Naar Excel
              </button>
            )}
            {canEdit && dirty && !pending && <span className="text-sm text-ink-soft">Nog niet bewaard.</span>}
            {canEdit && props.mailEnabled && (day.absences.length > 0 || moves.length > 0) && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="size-4 accent-ink" />
                Vervangers met een account een mail sturen
              </label>
            )}
          </div>
          {message && (
            <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm print:hidden ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
              {message.text}
            </p>
          )}
          <p className="mt-8 hidden text-xs print:block">
            {school.name}, vervangingen van {longDate(date)}, volgens het rooster &ldquo;{published.name}&rdquo;.
          </p>
        </>
      )}
      {canEdit && <Tally rows={props.tally} yearStart={props.yearStart} name={name} />}
      {canEdit && (
        <p className="mt-4 text-sm print:hidden">
          <Link href={`/scholen/${organizationId}/vervangingen/overzicht`} className="font-medium underline underline-offset-2">
            Overzicht van de lesuitval
          </Link>{" "}
          <span className="text-ink-soft">per maand, per klas en per vak, voor de directie.</span>
        </p>
      )}
      {canEdit && published && <ScreenLink organizationId={organizationId} token={props.screenToken} />}
    </div>
  );
}

/** Wie dit schooljaar hoeveel overnam, zodat de roostermaker de last eerlijk kan spreiden. */
function Tally(props: { rows: TallyRow[]; yearStart: string; name: (id: string | null) => string }) {
  const rows = props.rows.filter((r) => props.name(r.teacherId) !== "?");
  const total = (r: TallyRow) => r.lessons + r.opvang + r.duties;
  const max = Math.max(1, ...rows.map(total));
  return (
    <details className="mt-6 rounded-xl bg-paper p-6 print:hidden" data-tally>
      <summary className="cursor-pointer text-lg font-semibold">Wie nam dit schooljaar al iets over?</summary>
      <p className="mt-2 text-sm text-ink-soft">
        Alle bewaarde dagen sinds {longDate(props.yearStart)}, ook dagen die al vooruit geregeld zijn. Wie afwezig was, staat hier
        bewust niet. Bij het kiezen van een vervanger zakt wie de voorbije {RECENT_WEEKS} weken al vaak overnam.
      </p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm">Nog niemand nam iets over.</p>
      ) : (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-ink-soft">
              <th className="py-1.5 pr-3 font-medium">Leerkracht</th>
              <th className="px-3 py-1.5 text-right font-medium">Lessen</th>
              <th className="px-3 py-1.5 text-right font-medium">Opvang</th>
              <th className="px-3 py-1.5 text-right font-medium">Toezichten</th>
              <th className="px-3 py-1.5 text-right font-medium">Dagen</th>
              <th className="w-1/3 py-1.5 pl-3 font-medium">
                <span className="sr-only">Samen</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.teacherId} className="border-t border-rule" data-tally-row={props.name(r.teacherId)}>
                <td className="py-1.5 pr-3">{props.name(r.teacherId)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.lessons}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.opvang}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.duties}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{r.days}</td>
                <td className="py-1.5 pl-3" aria-hidden>
                  <div className="h-2 rounded-full bg-ink" style={{ width: `${(total(r) / max) * 100}%` }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}

function Row(props: {
  affected: AffectedLesson;
  decision: Substitution | null;
  clash: string | null;
  canEdit: boolean;
  periodName: string;
  classes: string;
  room: string;
  name: (id: string | null) => string;
  candidates: ReturnType<typeof candidatesFor>;
  onDecide: (change: Partial<Substitution> | null) => void;
  // De opdracht die de afwezige leerkracht klaarzette.
  task: string;
}) {
  const { affected: a, decision, clash, canEdit, name, candidates } = props;
  const label = `${a.lesson.subject} ${props.classes}, ${props.periodName}`;
  const summary = decision
    ? decision.kind === "vervanger"
      ? `${name(decision.substituteId)} neemt over`
      : decision.kind === "opvang"
        ? decision.substituteId
          ? `Opvang door ${name(decision.substituteId)}`
          : "Opvang of studie"
        : "Les valt weg"
    : a.othersPresent.length > 0
      ? `Nog niet beslist (${a.othersPresent.map(name).join(", ")} is er wel)`
      : "Nog niet beslist";
  // Een gekozen persoon die geen kandidaat meer is (bv. intussen zelf ingezet), blijft zichtbaar in de lijst.
  const options = decision?.substituteId && !candidates.some((c) => c.teacher.id === decision.substituteId)
    ? [{ teacher: { id: decision.substituteId, name: name(decision.substituteId) }, reasons: [] as string[] }, ...candidates]
    : candidates;

  return (
    <tr className="border-b border-rule align-top" data-affected={`${a.lesson.subject} ${props.classes}`} data-period={a.period} data-decided={decision ? decision.kind : ""}>
      <td className="py-2.5 pr-3 whitespace-nowrap">{props.periodName}</td>
      <td className="py-2.5 pr-3 font-medium">{props.classes}</td>
      <td className="py-2.5 pr-3">{a.lesson.subject}</td>
      <td className="py-2.5 pr-3">{props.room}</td>
      <td className="py-2.5 pr-3">
        {a.absent.map(name).join(", ")}
        {props.task && (
          <span className="mt-1 block max-w-56 text-xs text-ink-soft" data-task>
            Opdracht: {props.task}
          </span>
        )}
      </td>
      <td className="py-2.5">
        {canEdit ? (
          <div className="flex flex-col gap-2 print:hidden">
            <div className="flex flex-wrap gap-2">
              <select
                value={decision?.kind ?? ""}
                onChange={(e) => props.onDecide(e.target.value ? { kind: e.target.value as SubstitutionKind } : null)}
                className={field}
                aria-label={`Wat gebeurt er met ${label}`}
              >
                <option value="">Nog niet beslist</option>
                {(Object.keys(substitutionKindLabels) as SubstitutionKind[]).map((k) => (
                  <option key={k} value={k}>
                    {substitutionKindLabels[k]}
                  </option>
                ))}
              </select>
              {decision && decision.kind !== "vervalt" && (
                <select
                  value={decision.substituteId ?? ""}
                  onChange={(e) => props.onDecide({ substituteId: e.target.value || null })}
                  className={`${field} max-w-[22rem]`}
                  aria-label={`${decision.kind === "vervanger" ? "Vervanger" : "Opvang"} voor ${label}`}
                  data-substitute
                >
                  <option value="">{decision.kind === "vervanger" ? "Kies wie overneemt…" : "Zonder naam"}</option>
                  {options.map((c) => (
                    <option key={c.teacher.id} value={c.teacher.id}>
                      {c.reasons.length && c.teacher.id !== decision.substituteId ? `${c.teacher.name}: ${c.reasons.join(", ")}` : c.teacher.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {decision && (
              <input
                value={decision.note}
                maxLength={200}
                onChange={(e) => props.onDecide({ note: e.target.value })}
                placeholder="Opmerking (bv. taak in de map)"
                className={field}
                aria-label={`Opmerking bij ${label}`}
              />
            )}
            {clash && (
              <p className="text-sm font-medium text-alarm" role="alert" data-substitution-clash>
                {clash}
              </p>
            )}
          </div>
        ) : null}
        <span className={canEdit ? "hidden print:inline" : ""} data-summary>
          {summary}
          {decision?.note && <span className="text-ink-soft">: {decision.note}</span>}
        </span>
      </td>
    </tr>
  );
}

function Mine(props: {
  items: MineItem[];
  name: (id: string | null) => string;
  classesOf: (ids: string[]) => string;
  lessonById: Map<string, SchoolData["lessons"][number]>;
  periodName: (p: number) => string;
  organizationId: string;
}) {
  const { items, name } = props;
  return (
    <section className="mt-6 rounded-xl bg-paper p-6 print:hidden" aria-labelledby="mine-title" data-mine>
      <h2 id="mine-title" className="text-lg font-semibold">
        Voor jou, de komende twee weken
      </h2>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-soft">Er verandert niets aan jouw lessen.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-1.5 text-sm">
          {items.map((item) => {
            if (item.cover) {
              const where = `de opvang van ${props.classesOf([item.cover.classId])}`;
              const coverText =
                item.role === "overnemen"
                  ? `Je neemt ${where} over.`
                  : item.substituteId
                    ? `${name(item.substituteId)} neemt ${where} over.`
                    : item.kind
                      ? `Voor ${where} is niemand nodig.`
                      : `${where[0].toUpperCase()}${where.slice(1)}: nog niet geregeld.`;
              return (
                <li key={`${item.date}-cover-${item.cover.classId}-${item.period}`} data-mine-item={`opvang-${item.role}`}>
                  <Link href={`?datum=${item.date}`} className="font-medium underline underline-offset-2">
                    {shortDate(item.date)}
                  </Link>
                  , {props.periodName(item.period)}: {coverText}
                </li>
              );
            }
            if (item.duty) {
              const where = `het toezicht op ${item.duty.postName}`;
              const dutyText =
                item.role === "overnemen"
                  ? `Je neemt ${where} over.`
                  : item.substituteId
                    ? `${name(item.substituteId)} neemt ${where} over.`
                    : item.kind
                      ? `Voor ${where} is niemand nodig.`
                      : `${where[0].toUpperCase()}${where.slice(1)}: nog niet geregeld.`;
              return (
                <li key={`${item.date}-duty-${item.duty.postName}-${item.period}`} data-mine-item={`toezicht-${item.role}`}>
                  <Link href={`?datum=${item.date}`} className="font-medium underline underline-offset-2">
                    {shortDate(item.date)}
                  </Link>
                  , {item.duty.breakName.toLowerCase()}: {dutyText}
                </li>
              );
            }
            const lesson = props.lessonById.get(item.lessonId);
            const what = lesson ? `${lesson.subject} ${props.classesOf(lesson.class_ids)}` : "Een les";
            const text =
              item.role === "overnemen"
                ? item.kind === "opvang"
                  ? `Je doet de opvang van ${what}.`
                  : `Je neemt ${what} over.`
                : item.kind === "vervanger"
                  ? `${name(item.substituteId)} neemt ${what} over.`
                  : item.kind === "opvang"
                    ? `${what}: opvang${item.substituteId ? ` door ${name(item.substituteId)}` : ""}.`
                    : item.kind === "vervalt"
                      ? `${what} valt weg.`
                      : `${what}: nog niet geregeld.`;
            return (
              <li key={`${item.date}-${item.lessonId}-${item.period}`} data-mine-item={item.role}>
                <Link href={`?datum=${item.date}`} className="font-medium underline underline-offset-2">
                  {shortDate(item.date)}
                </Link>
                , {props.periodName(item.period)}: {text}
                {item.note && <span className="text-ink-soft"> ({item.note})</span>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const weekdayShort = (date: string) => ["zo", "ma", "di", "wo", "do", "vr", "za"][new Date(`${date}T12:00:00Z`).getUTCDay()];

/** De lesdagen van de week naast elkaar: wie afwezig is en wat nog geregeld moet worden. */
function WeekStrip({ week, date, today, onLeave }: { week: WeekDaySummary[]; date: string; today: string; onLeave: (e: React.MouseEvent) => void }) {
  return (
    <nav className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2 print:hidden" aria-label="Deze week">
      {week.map((d) => {
        const open = d.openLessons + d.openDuties;
        const current = d.date === date;
        const label = !d.school ? "geen les" : d.absent === 0 ? "niemand afwezig" : `${d.absent} afwezig`;
        return (
          <Link
            key={d.date}
            href={`?datum=${d.date}`}
            onClick={onLeave}
            aria-current={current ? "date" : undefined}
            data-week-day={d.date}
            data-week-open={open}
            className={`rounded-lg px-3 py-2 text-sm ${current ? "bg-ink text-paper" : "bg-paper hover:bg-mist"} ${!d.school && !current ? "text-ink-soft" : ""}`}
          >
            <span className="block font-medium first-letter:uppercase">
              {weekdayShort(d.date)} {shortDate(d.date)}
              {d.date === today && <span className={current ? "" : "text-ink-soft"}> (vandaag)</span>}
            </span>
            <span className="block">{label}</span>
            {d.school && d.absent > 0 && (
              <span className={`block ${open > 0 ? (current ? "text-marker" : "text-alarm") : current ? "" : "text-good"}`}>
                {open > 0 ? `${open} nog open` : "alles geregeld"}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/** Een geheime link voor een scherm in de leraarskamer: de vervangingen van vandaag en de volgende lesdag. */
function ScreenLink({ organizationId, token: initial }: { organizationId: string; token: string | null }) {
  const [token, setToken] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const url = token ? `${origin}/scherm/${token}` : "";

  const create = () =>
    startTransition(async () => {
      const result = await createScreenLink(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setToken(result.token ?? null);
      setMessage({ ok: true, text: token ? "Er is een nieuwe link. De vorige werkt niet meer." : "De link is klaar." });
    });
  const disable = () =>
    startTransition(async () => {
      const result = await disableScreenLink(organizationId);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setToken(null);
      setMessage({ ok: true, text: "De link werkt niet meer." });
    });

  return (
    <details className="mt-6 rounded-xl bg-paper p-6 print:hidden" data-screen-link={token ? "aan" : "uit"}>
      <summary className="cursor-pointer text-lg font-semibold">Scherm in de leraarskamer</summary>
      <p className="mt-2 max-w-prose text-sm text-ink-soft">
        Open deze link op een scherm of tv: het toont de vervangingen van vandaag en de volgende lesdag, met namen, klassen, vakken en
        lokalen, zonder opmerkingen. Aanmelden is niet nodig, dus deel de link alleen binnen de school. Het scherm ververst elke minuut.
      </p>
      {token ? (
        <div className="mt-3 flex flex-col gap-3">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className={`${field} w-full font-mono`} aria-label="Link voor het scherm" />
          <div className="flex flex-wrap gap-2">
            <a href={url} target="_blank" rel="noreferrer" className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-ink)]">
              Scherm openen
            </a>
            <button type="button" onClick={create} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-rule)]">
              Nieuwe link maken
            </button>
            <button type="button" onClick={disable} disabled={pending} className="rounded-lg px-4 py-2 text-sm font-medium text-alarm">
              Link uitzetten
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={create} disabled={pending} className="mt-3 rounded-lg bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-60">
          Link maken
        </button>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-3 rounded-md px-3 py-2 text-sm ${message.ok ? "bg-mist" : "bg-alarm-bg text-alarm"}`}>
          {message.text}
        </p>
      )}
    </details>
  );
}
