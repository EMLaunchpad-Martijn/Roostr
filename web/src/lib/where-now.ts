// Waar is wie: op één lesuur van een dag, voor elke klas en elke leerkracht waar ze zijn. Voor het
// secretariaat (een ouder belt, een leerling moet opgehaald worden) en voor wie een collega zoekt.
// Een afwezige leerkracht staat er als "afwezig", zonder reden of notitie.
import { activitiesOn, withActivities, type ActivityPlan } from "./activities";
import { carePlanOn, type CarePlan } from "./care";
import { visitsOn, type StagePlan } from "./stages";
import { isStandby, meetingsOn, type MeetingPlan } from "./meetings";
import { classDay } from "./class-day";
import { examRoomOf, type ExamPlan } from "./exams";
import { partOfPeriod } from "./holidays";
import { periodTimes } from "./ical";
import type { SchoolData } from "./school-schema";
import { absentAt, affectedLessons, careOn, dayIndexOf, lessonsOn, relevantSubstitutions, schoolOpen, type SubstitutionDay, withMoves } from "./substitutions";
import type { Placement } from "./types";

export type WhereKind = "les" | "vervanging" | "examen" | "toezicht" | "begeleiding" | "overleg" | "permanentie" | "activiteit" | "stagebezoek" | "vrij" | "geen-les" | "afwezig";

export type WhereRow = {
  id: string;
  name: string;
  kind: WhereKind;
  // Het vak, het examen, de uitstap, of "Geen les".
  what: string;
  // Het lokaal (of de lokalen).
  where: string;
  // Bij een klas: de leerkracht(en). Bij een leerkracht: de klas(sen).
  who: string;
  // Anders dan in het gewone rooster.
  changed: boolean;
};

export type WhereAt = { period: number; classes: WhereRow[]; teachers: WhereRow[] };

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "nl", { numeric: true });

/**
 * Het lesuur dat nu bezig is (of het eerstvolgende), uit het uur in minuten sinds middernacht. Na het laatste
 * lesuur: het laatste. `during` is waar als het lesuur echt bezig is (niet in een pauze of voor de school).
 */
/** De minuten sinds middernacht in België (voor "welk lesuur is het nu"). */
export function brusselsMinutes(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("nl-BE", { timeZone: "Europe/Brussels", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

export function periodAt(grid: Pick<SchoolData["grid"], "periods">, minutes: number): { period: number; during: boolean } {
  const times = periodTimes(grid.periods);
  for (let p = 0; p < times.length; p++) {
    const t = times[p];
    if (!t) continue;
    if (minutes < t.start) return { period: p, during: false };
    if (minutes < t.end) return { period: p, during: true };
  }
  return { period: Math.max(0, grid.periods.length - 1), during: false };
}

/** Waar elke klas en elke leerkracht is op lesuur `period` van `date`. `data` zijn de gewone gegevens (zonder activiteiten). */
export function whereAt(
  data: SchoolData,
  placements: Placement[],
  date: string,
  day: SubstitutionDay,
  plans: { activities: ActivityPlan | null; exams: ExamPlan | null; care?: CarePlan | null; meetings?: MeetingPlan | null; stages?: StagePlan | null },
  period: number,
): WhereAt {
  placements = withMoves(data, placements, date, day.moves);
  const roomName = (id: string | null) => data.rooms.find((r) => r.id === id)?.name ?? "";
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name ?? "?";
  const classList = (ids: string[]) => [...new Set(ids)].map(className).sort((a, b) => a.localeCompare(b, "nl", { numeric: true })).join(", ");
  const open = schoolOpen(data, date, period);
  const part = partOfPeriod(data.grid, period);
  const none = (id: string, name: string): WhereRow => ({ id, name, kind: "geen-les", what: "Geen les", where: "", who: "", changed: false });

  // Klassen: uit de dagplanning, dezelfde regels als op het digibord.
  const classes = data.classes.map((c): WhereRow => {
    if (!open) return none(c.id, c.name);
    const plan = classDay(data, placements, date, day, { ...plans, pictos: null }, c.id);
    const item = plan.items.find((i) => i.first <= period && period <= i.last && !["speeltijd", "middag", "einde"].includes(i.kind));
    if (!item || item.kind === "tussenuur") return none(c.id, c.name);
    if (item.kind === "les") {
      const held = item.lessons.filter((l) => l.status !== "vervalt");
      if (held.length === 0) return { ...none(c.id, c.name), what: "Geen les (valt weg)", changed: true };
      return {
        id: c.id,
        name: c.name,
        kind: "les",
        what: [...new Set(held.map((l) => (l.status === "opvang" ? `Studie (${l.subject})` : l.subject)))].join(" of "),
        where: [...new Set(held.map((l) => l.room).filter(Boolean))].join(", "),
        who: [...new Set(held.map((l) => l.teacher).filter(Boolean))].join(", "),
        changed: held.some((l) => l.status !== "gewoon"),
      };
    }
    return { id: c.id, name: c.name, kind: item.kind === "examen" ? "examen" : item.kind === "activiteit" ? "activiteit" : "vrij", what: item.title, where: item.kind === "examen" ? item.detail : "", who: "", changed: true };
  });

  // Leerkrachten: afwezig, op uitstap, toezicht bij een examen, een vervanging, begeleiding van leerlingen, overleg of de eigen les.
  const daily = withActivities(data, plans.activities);
  const decided = relevantSubstitutions(affectedLessons(daily, placements, date, day.absences), day.substitutions);
  const held = open ? lessonsOn(daily, placements, date).filter((x) => x.placement.period === period) : [];
  const exams = plans.exams;
  const examMoments = exams ? exams.moments.filter((m) => m.date === date && m.part === part) : [];
  const examClasses = new Set(
    exams
      ? exams.moments
          .filter((m) => m.date === date)
          .flatMap((m) => exams.slots.filter((s) => s.momentId === m.id))
          .flatMap((s) => exams.exams.find((e) => e.id === s.examId)?.classIds ?? [])
      : [],
  );
  const trips = activitiesOn(plans.activities, date).filter((a) => a.part === null || a.part === part);
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  // Begeleiding van leerlingen die doorgaat (niet weggevallen door afwezigheid of een klas die er niet is).
  // Zonder de initialen van de leerling: die ziet alleen de begeleider zelf en wie het rooster maakt.
  const care = plans.care ? carePlanOn(plans.care, date) : null;
  const dayIndex = dayIndexOf(data.grid, date);
  const cancelledCare = new Set(careOn(data, care, date, day.absences, plans.stages ?? null).cancelled.map((c) => c.slot));
  const careItems = new Map((care?.items ?? []).map((i) => [i.id, i]));
  const careNow = open && care ? care.slots.filter((s) => s.day === dayIndex && s.period === period && careItems.has(s.itemId) && !cancelledCare.has(s)) : [];

  const meetingNow = open ? meetingsOn(data, plans.meetings ?? null, date).filter((m) => m.period === period) : [];

  const teachers = data.teachers.map((t): WhereRow => {
    if (!open) return none(t.id, t.name);
    if (absentAt(data.grid, day.absences, t.id, period)) return { id: t.id, name: t.name, kind: "afwezig", what: "Afwezig", where: "", who: "", changed: true };
    const trip = trips.find((a) => a.teacherIds.includes(t.id));
    if (trip) return { id: t.id, name: t.name, kind: "activiteit", what: trip.name, where: "", who: classList(trip.classIds), changed: true };
    const duty = exams && examMoments.flatMap((m) => (exams.duties ?? []).filter((d) => d.momentId === m.id && d.teacherId === t.id).map((d) => ({ m, d })))[0];
    if (duty) return { id: t.id, name: t.name, kind: "toezicht", what: "Toezicht examen", where: roomName(examRoomOf(exams!, duty.m.id, duty.d.classId)), who: className(duty.d.classId), changed: true };
    const sub = decided.find((s) => s.period === period && s.substituteId === t.id && s.kind !== "vervalt");
    if (sub) {
      const lesson = lessons.get(sub.lessonId);
      const at = held.find((x) => x.lesson.id === sub.lessonId);
      return {
        id: t.id,
        name: t.name,
        kind: "vervanging",
        what: `${sub.kind === "opvang" ? "Studie" : "Vervanging"}${lesson ? ` ${lesson.subject}` : ""}`,
        where: roomName(at?.placement.room_id ?? null),
        who: lesson ? classList(lesson.class_ids) : "",
        changed: true,
      };
    }
    // Op stagebezoek: de klas en de stageplaats, niet de leerling.
    const visit = open ? visitsOn(plans.stages ?? null, date, t.id).find(({ visit: v }) => v.from <= period && period <= v.to) : undefined;
    if (visit)
      return { id: t.id, name: t.name, kind: "stagebezoek", what: "Stagebezoek", where: [visit.placement.place, visit.placement.town].filter(Boolean).join(", "), who: className(visit.placement.classId), changed: true };
    const sessions = careNow.map((s) => careItems.get(s.itemId)!).filter((i) => i.staffId === t.id);
    if (sessions.length > 0)
      return { id: t.id, name: t.name, kind: "begeleiding", what: sessions.every((i) => i.inClass) ? "Begeleiding in de klas" : "Begeleiding van leerlingen", where: [...new Set(sessions.flatMap((i) => (i.inClass ? held.filter((x) => x.lesson.class_ids.some((c) => i.classIds.includes(c))).map((x) => roomName(x.placement.room_id)) : [roomName(i.roomId ?? null)])).filter(Boolean))].join(", "), who: classList(sessions.flatMap((i) => i.classIds)), changed: false };
    // Wie op dat uur niet beschikbaar is (bv. deeltijds), is er niet bij.
    const meeting = t.unavailable.some((u) => u.day === dayIndex && u.period === period) ? undefined : meetingNow.find((m) => m.meeting.staffIds.includes(t.id));
    if (meeting) return { id: t.id, name: t.name, kind: isStandby(meeting.meeting) ? "permanentie" : "overleg", what: meeting.meeting.name, where: "", who: "", changed: false };
    const own = held.filter((x) => x.lesson.teacher_ids.includes(t.id) && !x.lesson.class_ids.every((c) => examClasses.has(c)));
    if (own.length > 0)
      return {
        id: t.id,
        name: t.name,
        kind: "les",
        what: [...new Set(own.map((x) => x.lesson.subject))].join(", "),
        where: [...new Set(own.map((x) => roomName(x.placement.room_id)).filter(Boolean))].join(", "),
        who: classList(own.flatMap((x) => x.lesson.class_ids)),
        changed: false,
      };
    return { ...none(t.id, t.name), kind: "vrij", what: "Geen les" };
  });

  return { period, classes: classes.sort(byName), teachers: teachers.sort(byName) };
}
