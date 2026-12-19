// Twee roosters vergelijken: wat staat op een ander moment, en welk rooster is beter?
import { lessonLabel, scoreOf, slotName } from "./schedule-check";
import type { SchoolData } from "./school-schema";
import type { Placement, Score } from "./types";

export type LessonChange = {
  lessonId: string;
  label: string;
  // Lesuren die alleen in het ene of het andere rooster staan, in woorden.
  before: string[];
  after: string[];
};

export type Comparison = {
  // Lesuren die op een ander moment staan.
  movedHours: number;
  // Lesuren op hetzelfde moment, maar in een ander lokaal.
  roomChanges: number;
  changes: LessonChange[];
  before: Score;
  after: Score;
};

const key = (p: Placement) => `${p.day}-${p.period}`;
const bySlot = (a: Placement, b: Placement) => a.day - b.day || a.period - b.period;

/** Vergelijkt rooster `after` (bv. wat nu op het scherm staat) met rooster `before` (bv. een bewaarde versie). */
export function compareSchedules(school: SchoolData, before: Placement[], after: Placement[]): Comparison {
  const group = (list: Placement[]) => {
    const map = new Map<string, Placement[]>();
    for (const p of list) map.set(p.lesson_id, [...(map.get(p.lesson_id) ?? []), p]);
    return map;
  };
  const a = group(before);
  const b = group(after);
  const changes: LessonChange[] = [];
  let movedHours = 0;
  let roomChanges = 0;

  for (const lesson of school.lessons) {
    const was = a.get(lesson.id) ?? [];
    const now = b.get(lesson.id) ?? [];
    const wasSlots = new Set(was.map(key));
    const nowSlots = new Set(now.map(key));
    const gone = was.filter((p) => !nowSlots.has(key(p))).sort(bySlot);
    const added = now.filter((p) => !wasSlots.has(key(p))).sort(bySlot);
    for (const p of now) {
      const same = was.find((q) => key(q) === key(p));
      if (same && same.room_id !== p.room_id) roomChanges++;
    }
    if (gone.length === 0 && added.length === 0) continue;
    movedHours += Math.max(gone.length, added.length);
    changes.push({
      lessonId: lesson.id,
      label: lessonLabel(school, lesson),
      before: gone.map((p) => slotName(school.grid, p.day, p.period)),
      after: added.map((p) => slotName(school.grid, p.day, p.period)),
    });
  }
  return { movedHours, roomChanges, changes, before: scoreOf(school, before), after: scoreOf(school, after) };
}

/**
 * De lesuren van `after` die in `before` niet op dat moment stonden (per lesopdracht), als sleutels "les@dag-uur".
 * Om na opnieuw berekenen in het rooster te tonen wat verschoven is.
 */
export function movedHours(before: Placement[], after: Placement[]): Set<string> {
  const was = new Set(before.map((p) => `${p.lesson_id}@${key(p)}`));
  return new Set(after.map((p) => `${p.lesson_id}@${key(p)}`).filter((k) => !was.has(k)));
}

/** Wat er voor één leerkracht verandert tussen twee gepubliceerde roosters, in gewone zinnen. */
export type PersonalChange = { lessonId: string; text: string };

/**
 * De wijzigingen voor één leerkracht: lessen op een ander moment, erbij of weg, en lessen die op hetzelfde
 * moment blijven maar naar een ander lokaal gaan. Voor de mail bij het publiceren en "Wat verandert er voor jou".
 */
export function teacherChanges(school: SchoolData, before: Placement[], after: Placement[], teacherId: string): PersonalChange[] {
  const mine = school.lessons.filter((l) => l.teacher_ids.includes(teacherId));
  const room = (id: string | null | undefined) => school.rooms.find((r) => r.id === id)?.name ?? null;
  const out: PersonalChange[] = [];
  for (const lesson of mine) {
    const was = before.filter((p) => p.lesson_id === lesson.id).sort(bySlot);
    const now = after.filter((p) => p.lesson_id === lesson.id).sort(bySlot);
    const wasSlots = new Set(was.map(key));
    const nowSlots = new Set(now.map(key));
    const gone = was.filter((p) => !nowSlots.has(key(p))).map((p) => slotName(school.grid, p.day, p.period));
    const added = now.filter((p) => !wasSlots.has(key(p))).map((p) => slotName(school.grid, p.day, p.period));
    const label = lessonLabel(school, lesson);
    if (gone.length > 0 && added.length > 0) out.push({ lessonId: lesson.id, text: `${label}: niet meer ${gone.join(", ")}, wel ${added.join(", ")}` });
    else if (added.length > 0) out.push({ lessonId: lesson.id, text: `${label}: erbij ${added.join(", ")}` });
    else if (gone.length > 0) out.push({ lessonId: lesson.id, text: `${label}: valt weg ${gone.join(", ")}` });
    for (const p of now) {
      const same = was.find((q) => key(q) === key(p));
      const from = room(same?.room_id);
      const to = room(p.room_id);
      if (same && same.room_id !== p.room_id && to) {
        out.push({ lessonId: lesson.id, text: `${label}, ${slotName(school.grid, p.day, p.period)}: in ${to}${from ? ` in plaats van ${from}` : ""}` });
      }
    }
  }
  return out;
}
