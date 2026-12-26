// Campussen (vestigingen): een lokaal ligt op een campus, een klas heeft er een.
// Dezelfde regels als de solver (solver/roostr_solver/feasibility.py: uses_campuses,
// class_campus, suitable_rooms, lesson_campus, can_switch_campus_after).
import type { SchoolData } from "./school-schema";
import type { Lesson, Room, TimeGrid } from "./types";

/** De campussen van de school, zoals ze bij de lokalen staan, op naam gesorteerd. */
export function campusesOf(school: Pick<SchoolData, "rooms">): string[] {
  return [...new Set(school.rooms.map((r) => r.campus).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "nl"));
}

/** Heeft de school meer dan één campus? Dan telt de tijd om van campus te wisselen. */
export const usesCampuses = (school: Pick<SchoolData, "rooms">): boolean => campusesOf(school).length > 1;

/** De campus van de klassen van deze les, als ze allemaal dezelfde hebben. */
export function classCampus(school: SchoolData, lesson: Lesson): string | null {
  const campuses = new Set(school.classes.filter((c) => lesson.class_ids.includes(c.id)).map((c) => c.campus || null));
  return campuses.size === 1 ? [...campuses][0] : null;
}

function lessonSize(school: SchoolData, lesson: Lesson): number {
  if (lesson.size != null) return lesson.size;
  return lesson.class_ids.reduce((sum, id) => sum + (school.classes.find((c) => c.id === id)?.size ?? 0), 0);
}

// Per school (één object per wijziging) onthouden: dit wordt bij het slepen duizenden keren gevraagd.
type Cached = { rooms: SchoolData["rooms"]; classes: SchoolData["classes"]; lessons: SchoolData["lessons"]; perLesson: Map<string, Room[]> };
const cache = new WeakMap<SchoolData, Cached>();

const listedLessons = new WeakMap<SchoolData["lessons"], Set<Lesson>>();
function lessonIsListed(school: SchoolData, lesson: Lesson): boolean {
  let set = listedLessons.get(school.lessons);
  if (!set) listedLessons.set(school.lessons, (set = new Set(school.lessons)));
  return set.has(lesson);
}

/**
 * Lokalen waar de les kan staan: juiste soort, groot genoeg, en bij vaste lokalen alleen
 * die. Heeft de klas een campus, dan alleen lokalen op die campus, tenzij daar geen passend
 * lokaal is (een werkplaats die alleen op de andere campus bestaat).
 */
export function suitableRooms(school: SchoolData, lesson: Lesson): Room[] {
  let cached = cache.get(school);
  if (!cached || cached.rooms !== school.rooms || cached.classes !== school.classes || cached.lessons !== school.lessons) {
    cached = { rooms: school.rooms, classes: school.classes, lessons: school.lessons, perLesson: new Map() };
    cache.set(school, cached);
  }
  const { perLesson } = cached;
  // Alleen voor een les die in de lijst staat: een losse kopie met andere eisen krijgt een eigen antwoord.
  const listed = lessonIsListed(school, lesson);
  const known = listed ? perLesson.get(lesson.id) : undefined;
  if (known) return known;
  const size = lessonSize(school, lesson);
  const fixed = !!lesson.room_ids?.length;
  let rooms = school.rooms.filter((r) => r.type === lesson.room_type && r.capacity >= size && (!fixed || lesson.room_ids!.includes(r.id)));
  const campus = fixed ? null : classCampus(school, lesson);
  if (campus && rooms.some((r) => r.campus === campus)) rooms = rooms.filter((r) => r.campus === campus);
  if (listed) perLesson.set(lesson.id, rooms);
  return rooms;
}

/** De campus waar de les doorgaat: die van al haar passende lokalen, als dat er één is. */
export function lessonCampus(school: SchoolData, lesson: Lesson): string | null {
  const campuses = new Set(suitableRooms(school, lesson).map((r) => r.campus || null));
  return campuses.size === 1 ? [...campuses][0] : null;
}

/** Is er na dit lesuur tijd om naar een andere campus te gaan voor het volgende lesuur begint? */
export function canSwitchCampusAfter(grid: Pick<TimeGrid, "lunch_after" | "breaks_after" | "campus_switch_in_break">, period: number): boolean {
  return period === grid.lunch_after || (!!grid.campus_switch_in_break && (grid.breaks_after ?? []).includes(period));
}
