// Het deurbordje van een lokaal: wat er vandaag in dit lokaal gebeurt, per lesuur. Welke klas er les
// heeft en bij wie (met de vervanger als die er is), een examen, een reservatie van een collega, of dat
// het lokaal vrij is. Geen notities en geen reden van een afwezigheid: het bordje hangt aan de deur.
import { withActivities, type ActivityPlan } from "./activities";
import type { Booking } from "./bookings";
import type { CareRoomSlot } from "./care";
import { clock, ord } from "./class-day";
import type { ExamPlan } from "./exams";
import { freeDay, holidaysOf, lastMorningPeriod, parseIsoDate, partOfPeriod } from "./holidays";
import { periodTimes } from "./ical";
import { pictoFor, type PictoChoices, type PictoKey } from "./pictos";
import type { SchoolData } from "./school-schema";
import { absentAt, affectedLessons, dayIndexOf, lessonsOn, relevantSubstitutions, schoolOpen, type SubstitutionDay, withMoves } from "./substitutions";
import type { Placement } from "./types";

export type RoomLessonStatus = "gewoon" | "vervanger" | "opvang" | "vervalt" | "open";

export type RoomDayItem = {
  key: string;
  kind: "les" | "examen" | "reservatie" | "vrij" | "speeltijd" | "middag";
  start: string | null;
  end: string | null;
  first: number;
  last: number;
  // Het vak, "Examen Wiskunde", wat de collega bij de reservatie schreef, of "Vrij".
  title: string;
  picto: PictoKey;
  text?: string;
  // De klassen in het lokaal.
  classes: string;
  // Wie er vandaag lesgeeft, toezicht houdt of reserveerde.
  teacher: string;
  status: RoomLessonStatus;
  // "1ste lesuur" of "3de en 4de lesuur".
  periods: string;
};

export type RoomDay = { date: string; room: string; reason: string | null; items: RoomDayItem[] };

type Slot = Omit<RoomDayItem, "key" | "start" | "end" | "first" | "last" | "periods">;

const periodsLabel = (first: number, last: number) => (first === last ? `${ord(first + 1)} lesuur` : `${ord(first + 1)} tot ${ord(last + 1)} lesuur`);

/** Het deurbordje van een lokaal op een datum. `data` zijn de gewone schoolgegevens (zonder activiteiten). */
export function roomDay(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  plans: { activities: ActivityPlan | null; exams: ExamPlan | null; pictos: PictoChoices | null; bookings: Booking[]; care?: CareRoomSlot[] },
  roomId: string,
): RoomDay {
  placements = withMoves(data, placements, date, day.moves);
  const roomName = data.rooms.find((r) => r.id === roomId)?.name ?? "";
  const d = parseIsoDate(date);
  if (!d || dayIndexOf(data.grid, date) === null) return { date, room: roomName, reason: "Op deze dag is er geen school.", items: [] };
  const free = freeDay(holidaysOf(data.grid), d);
  if (free) return { date, room: roomName, reason: free.name ? `Geen school: ${free.name}.` : "Geen school.", items: [] };
  const open = data.grid.periods.map((_, p) => p).filter((p) => schoolOpen(data, date, p));
  if (open.length === 0) return { date, room: roomName, reason: "Op deze dag is er geen les.", items: [] };

  const teacher = (id: string | null) => data.teachers.find((t) => t.id === id)?.name ?? "";
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name ?? "?";
  const classList = (ids: string[]) => [...new Set(ids)].map(className).sort((a, b) => a.localeCompare(b, "nl", { numeric: true })).join(", ");
  const slots = new Map<number, Slot>();

  // 1. Examens in dit lokaal. Klassen met een examen hebben die dag geen gewone les.
  const examClasses = new Set<string>();
  const exams = plans.exams;
  if (exams) {
    const moments = exams.moments.filter((m) => m.date === date);
    for (const m of moments) {
      for (const slot of exams.slots.filter((s) => s.momentId === m.id)) {
        for (const c of exams.exams.find((e) => e.id === slot.examId)?.classIds ?? []) examClasses.add(c);
      }
      const here = (exams.rooms ?? []).filter((r) => r.momentId === m.id && r.roomId === roomId).map((r) => r.classId);
      const sitting = here.filter((c) => exams.slots.some((s) => s.momentId === m.id && exams.exams.find((e) => e.id === s.examId)?.classIds.includes(c)));
      if (sitting.length === 0) continue;
      const subjects = [
        ...new Set(
          exams.slots
            .filter((s) => s.momentId === m.id)
            .map((s) => exams.exams.find((e) => e.id === s.examId))
            .filter((e) => e && e.classIds.some((c) => sitting.includes(c)))
            .map((e) => e!.subject),
        ),
      ].sort((a, b) => a.localeCompare(b, "nl"));
      const watchers = [...new Set((exams.duties ?? []).filter((x) => x.momentId === m.id && sitting.includes(x.classId)).map((x) => teacher(x.teacherId)))].filter(Boolean);
      const picto = pictoFor(subjects[0] ?? "", plans.pictos);
      for (const p of open) {
        if (partOfPeriod(data.grid, p) !== m.part) continue;
        slots.set(p, {
          kind: "examen",
          title: `Examen ${subjects.join(" en ")}`,
          picto: picto.key,
          text: picto.text,
          classes: classList(sitting),
          teacher: watchers.join(" en "),
          status: "gewoon",
        });
      }
    }
  }

  // 2. De lessen in dit lokaal, met wat er vandaag verandert. Een klas op uitstap maakt het lokaal vrij.
  const daily = withActivities(data, plans.activities);
  const decided = relevantSubstitutions(affectedLessons(daily, placements, date, day.absences), day.substitutions);
  const byPeriod = new Map<number, { subject: string; classIds: string[]; teacher: string; status: RoomLessonStatus }[]>();
  for (const { lesson, placement } of lessonsOn(daily, placements, date)) {
    const p = placement.period;
    if (placement.room_id !== roomId || slots.has(p)) continue;
    if (lesson.class_ids.length > 0 && lesson.class_ids.every((c) => examClasses.has(c))) continue;
    const away = lesson.teacher_ids.filter((t) => absentAt(data.grid, day.absences, t, p));
    const present = lesson.teacher_ids.filter((t) => !away.includes(t)).map(teacher);
    const s = away.length > 0 ? decided.find((x) => x.lessonId === lesson.id && x.period === p) : undefined;
    const status: RoomLessonStatus = away.length === 0 ? "gewoon" : !s ? (present.length > 0 ? "gewoon" : "open") : s.kind;
    const extra = s && s.kind !== "vervalt" ? teacher(s.substituteId) : "";
    const list = byPeriod.get(p) ?? [];
    list.push({ subject: lesson.subject, classIds: lesson.class_ids, teacher: [...present, extra].filter(Boolean).join(" en "), status });
    byPeriod.set(p, list);
  }
  for (const [p, list] of byPeriod) {
    // Een les die wegvalt maakt het lokaal niet bezet, maar blijft zichtbaar als er verder niets is.
    const held = list.filter((l) => l.status !== "vervalt");
    const shown = held.length > 0 ? held : list;
    shown.sort((a, b) => a.subject.localeCompare(b.subject, "nl"));
    const picto = pictoFor(shown[0].subject, plans.pictos);
    const status = shown.find((l) => l.status !== "gewoon")?.status ?? "gewoon";
    slots.set(p, {
      kind: "les",
      title: [...new Set(shown.map((l) => l.subject))].join(" en "),
      picto: picto.key,
      text: picto.text,
      classes: classList(shown.flatMap((l) => l.classIds)),
      teacher: [...new Set(shown.map((l) => l.teacher).filter(Boolean))].join(" en "),
      status,
    });
  }

  // 2b. Begeleiding in dit lokaal (bv. kine): met de begeleider, nooit de leerling. Is de begeleider afwezig, dan is het lokaal vrij.
  const weekday = dayIndexOf(data.grid, date);
  for (const c of plans.care ?? []) {
    if (c.roomId !== roomId || c.day !== weekday || !open.includes(c.period)) continue;
    const current = slots.get(c.period);
    if (current && !(current.kind === "les" && current.status === "vervalt")) continue;
    if (absentAt(data.grid, day.absences, c.staffId, c.period)) continue;
    slots.set(c.period, { kind: "les", title: "Begeleiding", picto: "zorg", classes: "", teacher: teacher(c.staffId), status: "gewoon" });
  }

  // 3. Reservaties door collega's, waar geen les is (of de les wegvalt).
  for (const b of plans.bookings) {
    if (b.date !== date || b.roomId !== roomId || !open.includes(b.period)) continue;
    const current = slots.get(b.period);
    if (current && !(current.kind === "les" && current.status === "vervalt")) continue;
    slots.set(b.period, { kind: "reservatie", title: b.note || "Gereserveerd", picto: "les", classes: "", teacher: b.userName, status: "gewoon" });
  }

  // 4. Van het eerste tot het laatste lesuur van de dag, met de pauzes ertussen.
  const times = periodTimes(data.grid.periods);
  const startOf = (p: number) => (times[p] ? clock(times[p]!.start) : null);
  const endOf = (p: number) => (times[p] ? clock(times[p]!.end) : null);
  const lunch = lastMorningPeriod(data.grid);
  const breaks = new Set(data.grid.breaks_after ?? []);
  const items: RoomDayItem[] = [];
  const vrij: Slot = { kind: "vrij", title: "Vrij", picto: "vrij", classes: "", teacher: "", status: "gewoon" };
  const same = (a: Slot, b: Slot) => a.kind === b.kind && a.title === b.title && a.classes === b.classes && a.teacher === b.teacher && a.status === b.status;
  const first = open[0];
  const last = open.at(-1)!;
  for (let p = first; p <= last; p++) {
    if (!open.includes(p)) continue;
    const slot = slots.get(p) ?? vrij;
    const prev = items.at(-1);
    // Een blok van twee lesuren of een vrije periode na elkaar wordt één onderdeel.
    if (prev && prev.last === p - 1 && prev.kind !== "speeltijd" && prev.kind !== "middag" && same(prev, slot)) {
      prev.last = p;
      prev.end = endOf(p);
      prev.periods = periodsLabel(prev.first, p);
    } else {
      items.push({ ...slot, key: `${slot.kind}:${p}`, start: startOf(p), end: endOf(p), first: p, last: p, periods: periodsLabel(p, p) });
    }
    if (p < last && (p === lunch || breaks.has(p))) {
      // Een examen loopt door de speeltijd heen.
      const after = slots.get(p + 1);
      if (slot.kind === "examen" && after && same(slot, after)) continue;
      const lunchBreak = p === lunch;
      items.push({
        key: `${lunchBreak ? "middag" : "speeltijd"}:${p}`,
        kind: lunchBreak ? "middag" : "speeltijd",
        start: endOf(p),
        end: times[p + 1] ? clock(times[p + 1]!.start) : null,
        first: p,
        last: p,
        title: lunchBreak ? "Middagpauze" : "Speeltijd",
        picto: lunchBreak ? "middag" : "speeltijd",
        classes: "",
        teacher: "",
        status: "gewoon",
        periods: "",
      });
    }
  }
  return { date, room: roomName, reason: null, items };
}

const minutes = (value: string | null) => {
  const m = value ? /^(\d{1,2})\.(\d{2})$/.exec(value) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Wat er nu in het lokaal gebeurt en wat erna komt (zonder pauzes), om groot bovenaan het bordje te tonen. */
export function roomNow(items: RoomDayItem[], now: number): { current: RoomDayItem | null; next: RoomDayItem | null } {
  const real = items.filter((i) => i.kind !== "speeltijd" && i.kind !== "middag");
  const current = real.find((i) => {
    const s = minutes(i.start);
    const e = minutes(i.end);
    return s !== null && s <= now && (e === null || now < e);
  }) ?? null;
  const next = real.find((i) => {
    const s = minutes(i.start);
    return s !== null && s > now;
  }) ?? null;
  return { current, next };
}

/** Is het lokaal bezet volgens dit onderdeel? Een les die wegvalt of een vrij lesuur niet. */
export const occupied = (item: RoomDayItem | null) => !!item && item.kind !== "vrij" && !(item.kind === "les" && item.status === "vervalt");
