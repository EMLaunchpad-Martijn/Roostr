// Het rooster uit een ander programma overnemen: elk lesuur uit het bestand ("kaart") zoeken
// bij de lesopdrachten van de school en er een plaats in het rooster van Roostr van maken.
import { preferredRoom, roomSuits } from "./schedule-check";
import type { SchoolData } from "./school-schema";
import type { Lesson, Placement } from "./types";

/** Eén lesuur uit het rooster van het andere programma, met namen zoals Roostr ze inlas. */
export type Card = {
  subject: string;
  teachers: string[];
  classes: string[];
  /** De naam van het lokaal, of leeg als het bestand er geen geeft. */
  room: string;
  day: number;
  period: number;
  week: "A" | "B" | null;
};

export type RosterImport = {
  placements: Placement[];
  /** Lesuren uit het bestand waar geen lesopdracht bij gevonden is, in gewone taal. */
  unmatched: string[];
  /** Lesuren op een dag of een lesuur dat niet in de dagindeling staat. */
  outside: number;
  /** Lesuren zonder (bekend) lokaal in het bestand waar Roostr zelf een lokaal bij koos. */
  roomsChosen: number;
  /** Lesuren waarvoor de school geen passend lokaal heeft: ze staan niet in het rooster. */
  noRoom: number;
  /** Lesuren in een lokaal dat volgens de gegevens niet bij de les past, per vak en lokaal. */
  misfits: string[];
  /** Lesuren van lesopdrachten die niet in het bestand stonden. */
  missing: number;
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Zoekt bij elke kaart de lesopdracht met hetzelfde vak, die leerkracht en die klas. Meerdere
 * regels voor hetzelfde lesuur (een regel per klas of per leerkracht) worden één plaats.
 */
export function placeCards(school: SchoolData, cards: Card[]): RosterImport {
  const teacherId = new Map(school.teachers.map((t) => [norm(t.name), t.id]));
  const classId = new Map(school.classes.map((c) => [norm(c.name), c.id]));
  const roomByName = new Map(school.rooms.map((r) => [norm(r.name), r]));
  const bySubject = new Map<string, Lesson[]>();
  for (const lesson of school.lessons) bySubject.set(norm(lesson.subject), [...(bySubject.get(norm(lesson.subject)) ?? []), lesson]);

  const placed = new Map<string, Placement>();
  const hoursPlaced = new Map<string, number>();
  const unmatched = new Map<string, number>();
  let outside = 0;
  const at = (lesson: Lesson, card: Card) => `${lesson.id}|${card.day}|${card.period}`;

  for (const card of cards) {
    if (card.day < 0 || card.day >= school.grid.days.length || card.period < 0 || card.period >= school.grid.periods.length) {
      outside++;
      continue;
    }
    const teachers = card.teachers.map((name) => teacherId.get(norm(name)));
    const classes = card.classes.map((name) => classId.get(norm(name)));
    const candidates = (bySubject.get(norm(card.subject)) ?? []).filter(
      (l) => teachers.every((id) => id !== undefined && l.teacher_ids.includes(id)) && classes.every((id) => id !== undefined && l.class_ids.includes(id)),
    );
    if (candidates.length === 0 || (teachers.length === 0 && classes.length === 0)) {
      const who = [card.classes.join(" + "), card.teachers.join(" + ")].filter(Boolean).join(", ");
      const text = `${card.subject || "Les zonder vak"}${who ? ` (${who})` : ""}`;
      unmatched.set(text, (unmatched.get(text) ?? 0) + 1);
      continue;
    }
    const sameWeek = candidates.filter((l) => !card.week || !l.week || l.week === card.week);
    const pool = sameWeek.length > 0 ? sameWeek : candidates;
    // Eerst de lesopdracht die op dit lesuur al staat (een volgende regel van dezelfde les), dan een die nog uren over heeft.
    const lesson = pool.find((l) => placed.has(at(l, card))) ?? pool.find((l) => (hoursPlaced.get(l.id) ?? 0) < l.hours) ?? pool[0];
    const room = roomByName.get(norm(card.room));
    const existing = placed.get(at(lesson, card));
    if (existing) {
      if (!existing.room_id && room) existing.room_id = room.id;
      continue;
    }
    placed.set(at(lesson, card), { lesson_id: lesson.id, day: card.day, period: card.period, room_id: room?.id ?? "" });
    hoursPlaced.set(lesson.id, (hoursPlaced.get(lesson.id) ?? 0) + 1);
  }

  // Lesuren zonder lokaal: het eigen lokaal van de leerkracht of de klas als dat vrij is, anders het eerste passende vrije lokaal.
  const lessons = new Map(school.lessons.map((l) => [l.id, l]));
  const taken = new Set([...placed.values()].filter((p) => p.room_id).map((p) => `${p.room_id}|${p.day}|${p.period}`));
  let roomsChosen = 0;
  let noRoom = 0;
  const placements: Placement[] = [];
  const misfits = new Map<string, number>();
  for (const p of placed.values()) {
    const lesson = lessons.get(p.lesson_id)!;
    if (!p.room_id) {
      const suitable = school.rooms.filter((r) => roomSuits(school, lesson, r));
      const free = (id: string) => !taken.has(`${id}|${p.day}|${p.period}`);
      const home = preferredRoom(school, lesson)?.roomId;
      const choice = (home && free(home) ? home : undefined) ?? suitable.find((r) => free(r.id))?.id ?? suitable[0]?.id;
      if (!choice) {
        noRoom++;
        continue;
      }
      p.room_id = choice;
      taken.add(`${choice}|${p.day}|${p.period}`);
      roomsChosen++;
    } else {
      const room = school.rooms.find((r) => r.id === p.room_id)!;
      if (!roomSuits(school, lesson, room)) {
        const text = `${lesson.subject} in ${room.name}`;
        misfits.set(text, (misfits.get(text) ?? 0) + 1);
      }
    }
    placements.push(p);
  }
  placements.sort((a, b) => a.day - b.day || a.period - b.period || a.lesson_id.localeCompare(b.lesson_id));

  const counts = new Map<string, number>();
  for (const p of placements) counts.set(p.lesson_id, (counts.get(p.lesson_id) ?? 0) + 1);
  const missing = school.lessons.reduce((sum, l) => sum + Math.max(0, l.hours - (counts.get(l.id) ?? 0)), 0);
  const times = (entries: Map<string, number>) => [...entries].map(([text, n]) => (n === 1 ? text : `${text}, ${n} lesuren`));
  return { placements, unmatched: times(unmatched), outside, roomsChosen, noRoom, misfits: times(misfits), missing };
}

