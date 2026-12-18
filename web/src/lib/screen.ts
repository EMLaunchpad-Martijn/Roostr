// Het scherm in de leraarskamer: de vervangingen van een dag, groot en zonder knoppen, te openen
// met een geheime link zonder aan te melden. Er staan alleen namen, klassen, vakken en lokalen op:
// geen opmerkingen en geen reden van een afwezigheid.
import { activitiesOn, type ActivityPlan } from "./activities";
import { breakName, type DutyPlan } from "./duties";
import type { SchoolData } from "./school-schema";
import {
  affectedCovers,
  affectedDuties,
  affectedLessons,
  relevantCoverSubstitutions,
  relevantDutySubstitutions,
  relevantSubstitutions,
  type SubstitutionDay,
  withMoves,
} from "./substitutions";
import type { Placement } from "./types";

export type ScreenRow = {
  key: string;
  at: number;
  when: string;
  what: string;
  room: string;
  absent: string;
  // "vervanger", "opvang", "vervalt", "toezicht" of "open" (nog niets beslist).
  status: "vervanger" | "opvang" | "vervalt" | "toezicht" | "open" | "verschoven" | "lokaal";
  who: string;
};

export type ScreenBoard = { absent: string[]; rows: ScreenRow[] };

const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

export const screenStatusLabels: Record<ScreenRow["status"], string> = {
  vervanger: "Vervangen door",
  opvang: "Opvang",
  vervalt: "Valt weg",
  toezicht: "Toezicht door",
  open: "Nog te regelen",
  verschoven: "Verschoven, bij",
  lokaal: "Ander lokaal, bij",
};

/** Wat er op het scherm staat voor deze dag, in de volgorde van de dag. */
export function screenBoard(data: SchoolData, placements: Placement[], date: string, day: SubstitutionDay, plan: DutyPlan | null): ScreenBoard {
  const planned = placements;
  placements = withMoves(data, placements, date, day.moves);
  const teacher = (id: string | null) => data.teachers.find((t) => t.id === id)?.name ?? "";
  const classes = (ids: string[]) => ids.map((id) => data.classes.find((c) => c.id === id)?.name ?? "?").join(", ");
  const room = (id: string) => data.rooms.find((r) => r.id === id)?.name ?? "";
  const affected = affectedLessons(data, placements, date, day.absences);
  const decided = relevantSubstitutions(affected, day.substitutions);
  const rows: ScreenRow[] = affected.map((a) => {
    const s = decided.find((x) => x.lessonId === a.lesson.id && x.period === a.period);
    const status: ScreenRow["status"] = !s ? "open" : s.kind;
    return {
      key: `les:${a.lesson.id}@${a.period}`,
      at: a.period * 2,
      when: `${ord(a.period + 1)} lesuur${data.grid.periods[a.period] ? ` (${data.grid.periods[a.period]})` : ""}`,
      what: `${classes(a.lesson.class_ids)} ${a.lesson.subject}`,
      room: room(a.roomId),
      absent: a.absent.map(teacher).join(", "),
      status,
      who: s && s.kind !== "vervalt" ? teacher(s.substituteId) : "",
    };
  });
  // Lessen die vandaag op een ander uur staan (zodat een klas later begint of vroeger klaar is).
  for (const m of day.moves ?? []) {
    const lesson = data.lessons.find((l) => l.id === m.lessonId);
    const placed = placements.find((p) => p.lesson_id === m.lessonId && p.period === m.to);
    if (!lesson || !placed) continue;
    rows.push({
      key: `verschoven:${m.lessonId}@${m.from}>${m.to}`,
      at: m.to * 2,
      when: `${ord(m.to + 1)} lesuur${data.grid.periods[m.to] ? ` (${data.grid.periods[m.to]})` : ""}`,
      what: `${classes(lesson.class_ids)} ${lesson.subject}`,
      room: room(placed.room_id),
      absent:
        m.from === m.to
          ? `in plaats van ${room(planned.find((p) => p.day === placed.day && p.lesson_id === m.lessonId && p.period === m.from)?.room_id ?? "") || "het gewone lokaal"}`
          : `in plaats van het ${ord(m.from + 1)} lesuur`,
      status: m.from === m.to ? "lokaal" : "verschoven",
      who: lesson.teacher_ids.map(teacher).filter(Boolean).join(", "),
    });
  }
  if (plan) {
    const duties = affectedDuties(data, plan, date, day.absences);
    const dutyDecided = relevantDutySubstitutions(duties, day.duties ?? []);
    for (const d of duties) {
      const x = dutyDecided.find((y) => y.postId === d.post.id && y.after === d.after);
      // Een toezicht waarvoor niemand nodig is, hoeft niet op het scherm.
      if (x && !x.substituteId) continue;
      rows.push({
        key: `toezicht:${d.post.id}@${d.after}`,
        at: d.after * 2 + 1,
        when: breakName(data.grid, d.after),
        what: `Toezicht ${d.post.name}`,
        room: "",
        absent: d.absent.map(teacher).join(", "),
        status: x ? "toezicht" : "open",
        who: teacher(x?.substituteId ?? null),
      });
    }
    // Opvang van een klas op een springuur, als wie opvangt afwezig is.
    const covers = affectedCovers(data, placements, plan, date, day.absences);
    const coverDecided = relevantCoverSubstitutions(covers, day.covers);
    for (const c of covers) {
      const x = coverDecided.find((y) => y.classId === c.classId && y.period === c.period);
      if (x && !x.substituteId) continue;
      rows.push({
        key: `opvang:${c.classId}@${c.period}`,
        at: c.period * 2,
        when: `${ord(c.period + 1)} lesuur${data.grid.periods[c.period] ? ` (${data.grid.periods[c.period]})` : ""}`,
        what: `${classes([c.classId])} springuur`,
        room: "",
        absent: teacher(c.absent),
        status: x ? "opvang" : "open",
        who: teacher(x?.substituteId ?? null),
      });
    }
  }
  rows.sort((a, b) => a.at - b.at || a.what.localeCompare(b.what, "nl", { numeric: true }));
  const absent = day.absences.map((a) => teacher(a.teacherId)).filter(Boolean).sort((a, b) => a.localeCompare(b, "nl"));
  return { absent, rows };
}

export type ScreenActivity = { key: string; name: string; part: string; classes: string; companions: string };

/**
 * De uitstappen en activiteiten van een dag, voor bovenaan het scherm: wie die dag weg is, weet zo meteen
 * waarom een klas of een collega er niet is. Alleen naam, dagdeel, klassen en begeleiders.
 */
export function screenActivities(data: Pick<SchoolData, "classes" | "teachers">, plan: ActivityPlan | null, date: string): ScreenActivity[] {
  const names = (list: { id: string; name: string }[], ids: string[]) =>
    ids
      .map((id) => list.find((x) => x.id === id)?.name)
      .filter((n): n is string => !!n)
      .sort((a, b) => a.localeCompare(b, "nl", { numeric: true }))
      .join(", ");
  return activitiesOn(plan, date).map((a) => ({
    key: a.id,
    name: a.name,
    part: a.part ?? "hele dag",
    classes: names(data.classes, a.classIds),
    companions: names(data.teachers, a.teacherIds),
  }));
}

/** Een nieuwe geheime sleutel voor de link van het scherm (32 tekens, niet te raden). */
export function newScreenToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Ziet dit eruit als een sleutel die Roostr maakte? Zo raakt een vreemde waarde de database niet. */
export const isScreenToken = (value: string) => /^[A-Za-z0-9_-]{32}$/.test(value);
