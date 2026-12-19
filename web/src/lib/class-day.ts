// De dagplanning van één klas, zoals de leerlingen ze zien: per lesuur het vak met een pictogram, de
// leerkracht en het lokaal, met de speeltijden, de middagpauze en het einde van de dag ertussen. Wat
// vandaag anders is (een vervanger, studie, een les die wegvalt, een uitstap, een examen) staat erbij.
// Geen notities en geen reden van een afwezigheid: de dagplanning kan op het bord in de klas staan.
import { activitiesOn, withActivities, type ActivityPlan } from "./activities";
import { classExams, examRoomOf, type ExamPlan } from "./exams";
import { classesOf, freeDay, freeFor, holidaysOf, lastMorningPeriod, onWeekday, parseIsoDate, partOfPeriod } from "./holidays";
import { periodTimes } from "./ical";
import { autoPicto, pictoFor, type PictoChoices, type PictoKey } from "./pictos";
import type { SchoolData } from "./school-schema";
import { absentAt, affectedLessons, dayIndexOf, lessonsOn, relevantSubstitutions, schoolOpen, type SubstitutionDay, withMoves } from "./substitutions";
import type { DayPart, Placement } from "./types";

export type ClassLessonStatus = "gewoon" | "vervanger" | "opvang" | "vervalt" | "open" | "verschoven" | "lokaal";

export type ClassDayLesson = {
  lessonId: string;
  subject: string;
  picto: PictoKey;
  text?: string;
  // Wie vandaag lesgeeft (bij een vervanger: de vervanger).
  teacher: string;
  // Wie afwezig is (alleen de naam), als dat de les verandert.
  absent: string;
  room: string;
  status: ClassLessonStatus;
};

export type ClassDayItem = {
  key: string;
  // Volgorde: lesuur * 2, een pauze erna * 2 + 1.
  at: number;
  kind: "les" | "speeltijd" | "middag" | "activiteit" | "examen" | "vrij" | "tussenuur" | "einde";
  start: string | null;
  end: string | null;
  title: string;
  picto: PictoKey;
  text?: string;
  detail: string;
  // De eerste en laatste periode die het onderdeel beslaat (voor een les: hetzelfde lesuur).
  first: number;
  last: number;
  lessons: ClassDayLesson[];
};

export type ClassDay = { date: string; schoolDay: boolean; reason: string | null; items: ClassDayItem[] };

/** "8.25" uit minuten sinds middernacht. */
export const clock = (minutes: number) => `${Math.floor(minutes / 60)}.${String(minutes % 60).padStart(2, "0")}`;

export const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

type Slot =
  | { kind: "les"; lessons: ClassDayLesson[] }
  | { kind: "activiteit" | "examen" | "vrij"; id: string; title: string; picto: PictoKey; text?: string; detail: string };

/** De dagplanning van een klas op een datum. `data` zijn de gewone schoolgegevens (zonder activiteiten). */
export function classDay(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  plans: { activities: ActivityPlan | null; exams: ExamPlan | null; pictos: PictoChoices | null },
  classId: string,
): ClassDay {
  placements = withMoves(data, placements, date, day.moves);
  const d = parseIsoDate(date);
  const dayIndex = dayIndexOf(data.grid, date);
  if (!d || dayIndex === null) return { date, schoolDay: false, reason: "Op deze dag is er geen school.", items: [] };
  const holidays = holidaysOf(data.grid);
  const free = freeDay(holidays, d);
  if (free) return { date, schoolDay: false, reason: free.name ? `Geen school: ${free.name}.` : "Geen school.", items: [] };
  const periods = data.grid.periods.map((_, p) => p);
  const open = periods.filter((p) => schoolOpen(data, date, p));
  if (open.length === 0) return { date, schoolDay: false, reason: "Op deze dag is er geen les.", items: [] };

  const teacher = (id: string | null) => data.teachers.find((t) => t.id === id)?.name ?? "";
  const room = (id: string | null) => data.rooms.find((r) => r.id === id)?.name ?? "";
  const lunch = lastMorningPeriod(data.grid);
  const inPart = (p: number, part: DayPart | null) => part === null || partOfPeriod(data.grid, p) === part;
  const slots = new Map<number, Slot>();

  // 1. Examens: op een examendag heeft de klas geen gewone les, ook niet in het andere dagdeel.
  const exams = plans.exams ? classExams(plans.exams, classId).filter((x) => x.moment.date === date) : [];
  // 2. Activiteiten (uitstap, sportdag) van deze klas.
  const activities = activitiesOn(plans.activities, date).filter((a) => a.classIds.includes(classId));
  for (const { moment, exam } of exams) {
    const picto = pictoFor(exam.subject, plans.pictos);
    const where = plans.exams ? room(examRoomOf(plans.exams, moment.id, classId)) : "";
    for (const p of open) if (inPart(p, moment.part)) slots.set(p, { kind: "examen", id: `examen:${exam.id}`, title: `Examen ${exam.subject}`, picto: picto.key, text: picto.text, detail: where });
  }
  for (const a of activities) {
    for (const p of open) if (inPart(p, a.part) && !slots.has(p)) slots.set(p, { kind: "activiteit", id: `activiteit:${a.id}`, title: a.name, picto: "uitstap", detail: "" });
  }

  if (exams.length === 0) {
    // 3. Een vrije periode voor deze klas (stage, een vrije namiddag): met de naam die de school gaf.
    for (const part of ["voormiddag", "namiddag"] as DayPart[]) {
      const partOpen = open.filter((p) => partOfPeriod(data.grid, p) === part && !slots.has(p));
      if (partOpen.length === 0 || !freeFor(holidays, d, part, [classId])) continue;
      const h = holidays.find(
        (x) => x.start <= date && date <= x.end && (!x.part || x.part === part) && onWeekday(x, date) && (classesOf(x)?.includes(classId) ?? false),
      );
      const name = h?.name || "Geen les";
      const auto = autoPicto(name);
      for (const p of partOpen) slots.set(p, { kind: "vrij", id: `vrij:${part}`, title: name, picto: auto.key === "les" ? "vrij" : auto.key, detail: "" });
    }

    // 4. De lessen, met wat er vandaag verandert door afwezigheden.
    const daily = withActivities(data, plans.activities);
    const decided = relevantSubstitutions(affectedLessons(daily, placements, date, day.absences), day.substitutions);
    for (const { lesson, placement } of lessonsOn(daily, placements, date)) {
      if (!lesson.class_ids.includes(classId) || slots.has(placement.period) && slots.get(placement.period)!.kind !== "les") continue;
      const p = placement.period;
      const away = lesson.teacher_ids.filter((t) => absentAt(data.grid, day.absences, t, p));
      const present = lesson.teacher_ids.filter((t) => !away.includes(t)).map(teacher);
      const s = away.length > 0 ? decided.find((x) => x.lessonId === lesson.id && x.period === p) : undefined;
      const move = (day.moves ?? []).find((m) => m.lessonId === lesson.id && m.to === p);
      const status: ClassLessonStatus =
        away.length === 0 ? (move ? (move.from === move.to ? "lokaal" : "verschoven") : "gewoon") : !s ? (present.length > 0 ? "gewoon" : "open") : s.kind;
      const picto = pictoFor(lesson.subject, plans.pictos);
      const extra = s && s.kind !== "vervalt" ? teacher(s.substituteId) : "";
      const entry: ClassDayLesson = {
        lessonId: lesson.id,
        subject: lesson.subject,
        picto: picto.key,
        text: picto.text,
        teacher: [...present, extra].filter(Boolean).join(" en "),
        absent: away.length > 0 && status !== "gewoon" ? away.map(teacher).join(" en ") : "",
        room: room(placement.room_id),
        status,
      };
      const slot = slots.get(p);
      if (slot?.kind === "les") slot.lessons.push(entry);
      else slots.set(p, { kind: "les", lessons: [entry] });
    }
    // Schoof een les naar een uur dat wegviel, dan tonen we alleen die les (niet ook wat wegvalt).
    for (const slot of slots.values()) {
      if (slot.kind === "les" && slot.lessons.some((l) => l.status === "verschoven")) slot.lessons = slot.lessons.filter((l) => l.status !== "vervalt" && l.status !== "open");
    }
  }

  const used = [...slots.keys()].sort((a, b) => a - b);
  if (used.length === 0) return { date, schoolDay: true, reason: "Deze klas heeft vandaag geen les.", items: [] };

  const times = periodTimes(data.grid.periods);
  const startOf = (p: number) => (times[p] ? clock(times[p]!.start) : null);
  const endOf = (p: number) => (times[p] ? clock(times[p]!.end) : null);
  const breaks = new Set(data.grid.breaks_after ?? []);
  const items: ClassDayItem[] = [];
  const first = used[0];
  const last = used.at(-1)!;
  const groupOf = (p: number) => {
    const s = slots.get(p);
    return s && s.kind !== "les" ? s.id : null;
  };

  for (let p = first; p <= last; p++) {
    const slot = slots.get(p);
    if (!slot) {
      if (!open.includes(p)) continue;
      // Een tussenuur: lesuren zonder les na elkaar worden één onderdeel.
      const prev = items.at(-1);
      if (prev?.kind === "tussenuur" && prev.last === p - 1) {
        prev.last = p;
        prev.end = endOf(p);
      } else {
        items.push({ key: `tussenuur:${p}`, at: p * 2, kind: "tussenuur", start: startOf(p), end: endOf(p), title: "Geen les", picto: "vrij", detail: "", first: p, last: p, lessons: [] });
      }
    } else if (slot.kind === "les") {
      const one = slot.lessons.length === 1 ? slot.lessons[0] : null;
      items.push({
        key: `les:${p}`,
        at: p * 2,
        kind: "les",
        start: startOf(p),
        end: endOf(p),
        title: one ? one.subject : slot.lessons.map((l) => l.subject).join(" of "),
        picto: one ? one.picto : slot.lessons[0].picto,
        text: one ? one.text : slot.lessons[0].text,
        detail: `${ord(p + 1)} lesuur`,
        first: p,
        last: p,
        lessons: slot.lessons.sort((a, b) => a.subject.localeCompare(b.subject, "nl")),
      });
    } else {
      const prev = items.at(-1);
      if (prev && prev.key === slot.id && prev.last === p - 1) {
        prev.last = p;
        prev.end = endOf(p);
      } else {
        items.push({ key: slot.id, at: p * 2, kind: slot.kind, start: startOf(p), end: endOf(p), title: slot.title, picto: slot.picto, text: slot.text, detail: slot.detail, first: p, last: p, lessons: [] });
      }
    }
    // Een pauze na dit lesuur, als er daarna nog iets is en het niet binnen één uitstap of examen valt.
    if (p < last && (p === lunch || breaks.has(p))) {
      const g = groupOf(p);
      if (g && g === groupOf(p + 1)) continue;
      const until = times[p + 1] ? clock(times[p + 1]!.start) : null;
      const lunchBreak = p === lunch;
      items.push({
        key: `${lunchBreak ? "middag" : "speeltijd"}:${p}`,
        at: p * 2 + 1,
        kind: lunchBreak ? "middag" : "speeltijd",
        start: endOf(p),
        end: until,
        title: lunchBreak ? "Middagpauze" : "Speeltijd",
        picto: lunchBreak ? "middag" : "speeltijd",
        detail: "",
        first: p,
        last: p,
        lessons: [],
      });
    }
  }
  items.push({ key: "einde", at: last * 2 + 1, kind: "einde", start: endOf(last), end: null, title: "Naar huis", picto: "naar-huis", detail: "", first: last, last, lessons: [] });
  return { date, schoolDay: true, reason: null, items };
}

export type ClassWeekCell = {
  subject: string;
  picto: PictoKey;
  text?: string;
  teacher: string;
  room: string;
  // Alleen in het weekrooster van één leerling: begeleiding op dat uur, en de les die de leerling dan mist.
  care?: boolean;
  missed?: boolean;
  // Alleen in het weekrooster van één leerling: die dag is de leerling op stage (teacher = stageplaats, room = gemeente).
  stage?: boolean;
};

/** Het vaste weekrooster van een klas (zonder vervangingen of vrije dagen), om af te drukken en op te hangen. */
export function classWeek(
  data: SchoolData,
  placements: Placement[],
  classId: string,
  week: "A" | "B" | null,
  choices: PictoChoices | null,
): ClassWeekCell[][][] {
  const teacher = (id: string) => data.teachers.find((t) => t.id === id)?.name ?? "";
  const room = (id: string | null) => data.rooms.find((r) => r.id === id)?.name ?? "";
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const grid: ClassWeekCell[][][] = data.grid.days.map(() => data.grid.periods.map(() => []));
  for (const p of placements) {
    const lesson = lessons.get(p.lesson_id);
    if (!lesson || !lesson.class_ids.includes(classId)) continue;
    if (week && lesson.week && lesson.week !== week) continue;
    const cell = grid[p.day]?.[p.period];
    if (!cell) continue;
    const picto = pictoFor(lesson.subject, choices);
    cell.push({ subject: lesson.subject, picto: picto.key, text: picto.text, teacher: lesson.teacher_ids.map(teacher).join(" en "), room: room(p.room_id) });
  }
  for (const day of grid) for (const cell of day) cell.sort((a, b) => a.subject.localeCompare(b.subject, "nl"));
  return grid;
}
