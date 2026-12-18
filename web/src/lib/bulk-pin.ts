/**
 * Alle lessen van één klas, leerkracht of lokaal in één keer vastzetten of losmaken, bv. om een klas
 * te houden zoals ze is en de rest opnieuw te laten berekenen.
 */
import type { SchoolData } from "./school-schema";
import type { Placement } from "./types";

export type EntityView = "klas" | "leerkracht" | "lokaal";

/** De lesuren van deze klas, leerkracht of dit lokaal in het rooster. */
export function placementsOfEntity(school: Pick<SchoolData, "lessons">, placements: Placement[], view: EntityView, id: string): Placement[] {
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  return placements.filter((p) => {
    const lesson = lessons.get(p.lesson_id);
    if (!lesson) return false;
    if (view === "klas") return lesson.class_ids.includes(id);
    if (view === "leerkracht") return lesson.teacher_ids.includes(id);
    return p.room_id === id;
  });
}

/** Hoeveel van deze lesuren al vast staan: alle, enkele of geen. */
export function pinState(list: Placement[], isPinned: (p: Placement) => boolean): "alle" | "enkele" | "geen" {
  const pinned = list.filter(isPinned).length;
  if (list.length > 0 && pinned === list.length) return "alle";
  return pinned > 0 ? "enkele" : "geen";
}
