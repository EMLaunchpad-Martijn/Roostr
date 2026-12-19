// Zuivere hulpfuncties om schoolgegevens te bewerken. Elke functie geeft een nieuwe kopie terug.
import type { SchoolData } from "./school-schema";
import type { Holiday, Lesson, Room, SchoolClass, Slot, StaffRole, Teacher } from "./types";

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export const defaultRoomTypes = ["klas", "labo", "techniek", "computer", "sport"];

export const roomTypeLabels: Record<string, string> = {
  klas: "Klaslokaal",
  labo: "Labo",
  techniek: "Techniek",
  computer: "Computerklas",
  sport: "Sport",
};

/** Alle soorten lokalen die in deze school voorkomen, plus de standaardsoorten. */
export function roomTypes(data: SchoolData): string[] {
  const all = new Set([...defaultRoomTypes, ...data.rooms.map((r) => r.type), ...data.lessons.map((l) => l.room_type)]);
  return [...all];
}

export const blankTeacher = (name = ""): Teacher => ({ id: newId("lkr"), name, unavailable: [], wishes: [] });
export const blankClass = (name = "", size = 20): SchoolClass => ({ id: newId("klas"), name, size });
export const blankRoom = (name = "", type = "klas", capacity = 30): Room => ({ id: newId("lok"), name, type, capacity });
export const blankLesson = (teacherId: string | null, classId: string): Lesson => ({
  id: newId("les"),
  subject: "",
  teacher_ids: teacherId ? [teacherId] : [],
  class_ids: [classId],
  hours: 1,
  room_type: "klas",
});

/** Hoeveel lesopdrachten verdwijnen of veranderen mee als je dit verwijdert? */
export function lessonsUsing(data: SchoolData, kind: "teacher" | "class", id: string): number {
  return data.lessons.filter((l) => (kind === "teacher" ? l.teacher_ids : l.class_ids).includes(id)).length;
}

/** Verwijdert een leerkracht. De lesopdrachten blijven staan, zo nodig zonder leerkracht. */
export function removeTeacher(data: SchoolData, id: string): SchoolData {
  return {
    ...data,
    teachers: data.teachers.filter((t) => t.id !== id),
    classes: data.classes.map((c) => (c.titular_id === id ? { ...c, titular_id: null } : c)),
    lessons: data.lessons.map((l) => (l.teacher_ids.includes(id) ? { ...l, teacher_ids: l.teacher_ids.filter((t) => t !== id) } : l)),
  };
}

/**
 * Draagt alle lesopdrachten van een leerkracht over aan een andere (bv. een interim of wie de
 * opdracht overneemt). De lessen houden hun id, dus het rooster blijft gelijk. Met `name` komt er
 * eerst een nieuwe leerkracht bij. Met `remove` verdwijnt de vorige leerkracht uit de lijst.
 */
export function transferLessons(
  data: SchoolData,
  fromId: string,
  to: { id: string } | { name: string },
  remove = false,
): { data: SchoolData; toId: string; moved: number } {
  let teachers = data.teachers;
  let toId: string;
  if ("name" in to) {
    const fresh = blankTeacher(to.name.trim());
    teachers = [...teachers, fresh];
    toId = fresh.id;
  } else toId = to.id;
  let moved = 0;
  const lessons = data.lessons.map((l) => {
    if (!l.teacher_ids.includes(fromId)) return l;
    moved++;
    return { ...l, teacher_ids: [...new Set(l.teacher_ids.map((t) => (t === fromId ? toId : t)))] };
  });
  // Wie alle lessen overneemt, wordt ook klastitularis.
  const classes = data.classes.map((c) => (c.titular_id === fromId ? { ...c, titular_id: toId } : c));
  const next = { ...data, teachers, classes, lessons };
  return { data: remove ? removeTeacher(next, fromId) : next, toId, moved };
}

/**
 * Geeft elke klas zonder vast lokaal een eigen klaslokaal ("Lokaal 1A") met genoeg plaatsen. Handig
 * voor een school die vanaf nul begint: zo heeft elke gewone les meteen een lokaal.
 */
export function roomsForClasses(data: SchoolData): { data: SchoolData; added: number } {
  const taken = new Set(data.rooms.map((r) => r.name.trim().toLocaleLowerCase("nl")));
  const rooms: Room[] = [];
  const classes = data.classes.map((c) => {
    if (c.home_room_id || !c.name.trim()) return c;
    const name = `Lokaal ${c.name.trim()}`.slice(0, 80);
    if (taken.has(name.toLocaleLowerCase("nl"))) return c;
    taken.add(name.toLocaleLowerCase("nl"));
    const room = { ...blankRoom(name, "klas", Math.max(30, c.size)), ...(c.campus ? { campus: c.campus } : {}) };
    rooms.push(room);
    return { ...c, home_room_id: room.id };
  });
  return rooms.length === 0 ? { data, added: 0 } : { data: { ...data, classes, rooms: [...data.rooms, ...rooms] }, added: rooms.length };
}

/**
 * Wist lesopdrachten, leerkrachten, klassen en lokalen, bv. na het uitproberen met de demoschool.
 * De dagindeling, vakanties en voorkeuren blijven: die horen bij de school, niet bij de verzonnen gegevens.
 */
export function clearSchoolData(data: SchoolData): SchoolData {
  const classIds = data.classes.map((c) => c.id);
  return { ...data, grid: gridWithout(data.grid, classIds), lessons: [], teachers: [], classes: [], rooms: [] };
}

/** Lesopdrachten waarvoor nog geen leerkracht gekozen is. */
export const withoutTeacher = (data: Pick<SchoolData, "lessons">): Lesson[] => data.lessons.filter((l) => l.teacher_ids.length === 0);

/** Verwijdert een klas. Lesopdrachten zonder andere klas verdwijnen mee. */
export function removeClass(data: SchoolData, id: string): SchoolData {
  return {
    ...data,
    // Een vrije periode voor alleen deze klas verdwijnt mee; ze mag niet voor de hele school gaan gelden.
    grid: gridWithout(data.grid, [id]),
    classes: data.classes.filter((c) => c.id !== id),
    lessons: data.lessons
      .map((l) => (l.class_ids.includes(id) ? { ...l, class_ids: l.class_ids.filter((c) => c !== id) } : l))
      .filter((l) => l.class_ids.length > 0),
  };
}

export function removeRoom(data: SchoolData, id: string): SchoolData {
  return {
    ...data,
    rooms: data.rooms.filter((r) => r.id !== id),
    // Wie dit lokaal als eigen of vast lokaal had, heeft er geen meer.
    teachers: data.teachers.map((t) => (t.home_room_id === id ? { ...t, home_room_id: null } : t)),
    classes: data.classes.map((c) => (c.home_room_id === id ? { ...c, home_room_id: null } : c)),
    lessons: data.lessons.map((l) =>
      l.room_ids?.includes(id) ? { ...l, room_ids: l.room_ids.filter((r) => r !== id) } : l,
    ),
  };
}

function mapSlots(data: SchoolData, map: (s: Slot) => Slot | null, mapLesson: (l: Lesson) => Lesson): SchoolData {
  const many = (slots: Slot[]) => slots.map(map).filter((s): s is Slot => s !== null);
  const wishes = (list: { slot: Slot; weight: number }[]) =>
    list.map((w) => ({ ...w, slot: map(w.slot) })).filter((w): w is { slot: Slot; weight: number } => w.slot !== null);
  return {
    ...data,
    grid: { ...data.grid, closed: many(data.grid.closed) },
    teachers: data.teachers.map((t) => ({
      ...t,
      unavailable: many(t.unavailable),
      wishes: wishes(t.wishes),
    })),
    classes: data.classes.map((c) => ({
      ...c,
      ...(c.unavailable ? { unavailable: many(c.unavailable) } : {}),
      ...(c.wishes ? { wishes: wishes(c.wishes) } : {}),
    })),
    rooms: data.rooms.map((r) => (r.unavailable ? { ...r, unavailable: many(r.unavailable) } : r)),
    lessons: data.lessons.map((l) => (l.not_days?.length || l.not_periods?.length ? mapLesson(l) : l)),
  };
}

/** Een lijst met dag- of lesuurnummers na het aanpassen van de dagindeling; leeg wordt weggelaten. */
const remap = (list: number[] | undefined, map: (n: number) => number | undefined) => {
  const out = [...new Set((list ?? []).map(map).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
  return out.length > 0 ? out : undefined;
};

/**
 * Zet de lesdagen. Slots (gesloten uren, beschikbaarheid, wensen) verhuizen mee
 * met de naam van de dag; slots op een geschrapte dag verdwijnen.
 */
export function setDays(data: SchoolData, days: string[]): SchoolData {
  const newIndex = new Map(days.map((d, i) => [d, i]));
  const old = data.grid.days;
  const moved = mapSlots(
    data,
    (s) => {
      const idx = newIndex.get(old[s.day]);
      return idx === undefined ? null : { day: idx, period: s.period };
    },
    (l) => ({ ...l, not_days: remap(l.not_days, (d) => newIndex.get(old[d])) }),
  );
  return { ...moved, grid: { ...moved.grid, days } };
}

/** Zet de lesuren. Bij minder lesuren verdwijnen de slots die buiten de dag vallen. */
export function setPeriods(data: SchoolData, periods: string[]): SchoolData {
  const n = periods.length;
  const clipped = mapSlots(
    data,
    (s) => (s.period < n ? s : null),
    (l) => ({ ...l, not_periods: remap(l.not_periods, (p) => (p < n ? p : undefined)) }),
  );
  const { lunch_after, breaks_after, lunch_window } = clipped.grid;
  return {
    ...clipped,
    grid: {
      ...clipped.grid,
      periods,
      breaks_after: breaks_after?.filter((p) => p < n - 1),
      lunch_after: lunch_after !== undefined && lunch_after < n - 1 ? lunch_after : undefined,
      ...(lunch_window ? { lunch_window: lunch_window.filter((p) => p < n) } : {}),
    },
  };
}

export const sameSlot = (a: Slot, b: Slot) => a.day === b.day && a.period === b.period;

export type Availability = "vrij" | "niet" | "liever_niet";

export function availabilityOf(teacher: Teacher, slot: Slot): Availability {
  if (teacher.unavailable.some((s) => sameSlot(s, slot))) return "niet";
  if (teacher.wishes.some((w) => sameSlot(w.slot, slot))) return "liever_niet";
  return "vrij";
}

/** Klikken wisselt: vrij → niet beschikbaar → liever niet → vrij. */
export function cycleAvailability(teacher: Teacher, slot: Slot): Teacher {
  const state = availabilityOf(teacher, slot);
  const unavailable = teacher.unavailable.filter((s) => !sameSlot(s, slot));
  const wishes = teacher.wishes.filter((w) => !sameSlot(w.slot, slot));
  if (state === "vrij") return { ...teacher, unavailable: [...unavailable, slot], wishes };
  if (state === "niet") return { ...teacher, unavailable, wishes: [...wishes, { slot, weight: 3 }] };
  return { ...teacher, unavailable, wishes };
}

export function toggleClosed(data: SchoolData, slot: Slot): SchoolData {
  const isClosed = data.grid.closed.some((s) => sameSlot(s, slot));
  return {
    ...data,
    grid: {
      ...data.grid,
      closed: isClosed ? data.grid.closed.filter((s) => !sameSlot(s, slot)) : [...data.grid.closed, slot],
    },
  };
}

/**
 * Een hele dag of een heel lesuur in één klik: welke vakjes je moet aanklikken (sommige meer dan eens) zodat ze
 * allemaal dezelfde stand krijgen. `order` is de volgorde waarin één klik de stand wisselt. Staan ze allemaal
 * gelijk, dan gaan ze samen naar de volgende stand; staan ze door elkaar, dan naar de tweede stand (bv. "niet
 * beschikbaar"). Null als er geen vakje te wisselen is.
 */
export function linePresses<S extends string>(slots: Slot[], stateOf: (slot: Slot) => S, order: readonly S[]): { target: S; presses: Slot[] } | null {
  const known = slots.filter((s) => order.includes(stateOf(s)));
  if (known.length === 0 || order.length < 2) return null;
  const states = known.map(stateOf);
  const same = states.every((s) => s === states[0]);
  const target = same ? order[(order.indexOf(states[0]) + 1) % order.length] : order[1];
  const presses: Slot[] = [];
  known.forEach((slot, i) => {
    const times = (order.indexOf(target) - order.indexOf(states[i]) + order.length) % order.length;
    for (let k = 0; k < times; k++) presses.push(slot);
  });
  return { target, presses };
}

/** Zet een lesuur waarop de klas niet op school is aan of uit. */
export function toggleClassAway(cls: SchoolClass, slot: Slot): SchoolClass {
  const away = cls.unavailable ?? [];
  return away.some((s) => sameSlot(s, slot))
    ? { ...cls, unavailable: away.filter((s) => !sameSlot(s, slot)) }
    : { ...cls, unavailable: [...away, slot] };
}

/** Klikken wisselt voor een klas: op school → niet op school → liever geen les → op school. */
export function cycleClassSlot(cls: SchoolClass, slot: Slot): SchoolClass {
  const away = cls.unavailable ?? [];
  const wishes = cls.wishes ?? [];
  const otherAway = away.filter((s) => !sameSlot(s, slot));
  const otherWishes = wishes.filter((w) => !sameSlot(w.slot, slot));
  if (away.some((s) => sameSlot(s, slot))) return { ...cls, unavailable: otherAway, wishes: [...otherWishes, { slot, weight: 3 }] };
  if (wishes.some((w) => sameSlot(w.slot, slot))) return { ...cls, unavailable: otherAway, wishes: otherWishes };
  return { ...cls, unavailable: [...otherAway, slot], wishes: otherWishes };
}

/** Is het lokaal elke week op dit lesuur niet beschikbaar (bv. de sporthal van de gemeente)? */
export function roomClosed(room: Pick<Room, "unavailable"> | undefined, day: number, period: number): boolean {
  return !!room?.unavailable?.some((s) => s.day === day && s.period === period);
}

/** Klikken wisselt voor een lokaal: beschikbaar ↔ niet beschikbaar. */
export function toggleRoomSlot(room: Room, slot: Slot): Room {
  const closed = room.unavailable ?? [];
  return closed.some((s) => sameSlot(s, slot)) ? { ...room, unavailable: closed.filter((s) => !sameSlot(s, slot)) } : { ...room, unavailable: [...closed, slot] };
}

/** Op hoeveel lesuren per week de klas op school is (open lesuren min de uren dat ze weg is). */
export function classOpenSlots(data: Pick<SchoolData, "grid">, cls: Pick<SchoolClass, "unavailable">): number {
  const closed = (s: Slot) => data.grid.closed.some((c) => sameSlot(c, s));
  const open = data.grid.days.length * data.grid.periods.length - data.grid.closed.length;
  return open - (cls.unavailable ?? []).filter((s) => !closed(s)).length;
}

export const staffRoleLabels: Record<StaffRole, string> = { leerkracht: "Leerkracht", begeleider: "Begeleider", therapeut: "Therapeut" };

/** "begeleider", "opvoeder", "kine" ... uit een cel in Excel; null = gewoon leerkracht of niet begrepen. */
export function parseStaffRole(text: string): StaffRole | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (/begeleid|opvoed|assist|ondersteun|zorg/.test(t)) return "begeleider";
  if (/therap|kine|logo|ergo|psycho|paramed|orthoped/.test(t)) return "therapeut";
  return null;
}

/** Een begeleider of therapeut: staat als tweede volwassene bij een les. */
export const isSupportStaff = (t: Pick<Teacher, "role">) => t.role === "begeleider" || t.role === "therapeut";

/**
 * Haalt klassen uit vrije periodes voor enkele klassen; een periode zonder klassen meer valt weg.
 * Verandert er niets, dan blijft de dagindeling hetzelfde object.
 */
function gridWithout(grid: SchoolData["grid"], classIds: string[]): SchoolData["grid"] {
  const gone = new Set(classIds);
  if (!grid.holidays?.some((h) => h.class_ids?.some((c) => gone.has(c)))) return grid;
  const holidays = grid.holidays.flatMap((h): Holiday[] => {
    if (!h.class_ids?.length) return [h];
    const left = h.class_ids.filter((c) => !gone.has(c));
    return left.length > 0 ? [{ ...h, class_ids: left }] : [];
  });
  return { ...grid, holidays };
}
