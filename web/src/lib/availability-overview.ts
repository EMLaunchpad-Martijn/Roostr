// Het overzicht van de beschikbaarheid van iedereen: per lesuur wie niet kan of liever niet, en of er genoeg
// leerkrachten overblijven voor de klassen die dan op school zijn.

import type { SchoolData } from "./school-schema";
import { isSupportStaff, sameSlot } from "./school-edit";
import type { Slot } from "./types";

export type SlotAvailability = {
  slot: Slot;
  /** Een lesuur zonder les voor de hele school. */
  closed: boolean;
  /** Wie op dit lesuur niet kan, alfabetisch. */
  notAvailable: Person[];
  /** Wie hier liever geen les heeft. */
  rather: Person[];
  /** Hoeveel leerkrachten (met lessen) hier wel kunnen. */
  available: number;
  /** Hoeveel klassen (met lessen) dan op school zijn. */
  classes: number;
  /**
   * Minder leerkrachten dan klassen: elke klas kan hier alleen les krijgen als klassen samen les hebben, een les
   * geen leerkracht heeft of een klas hier een vrij uur krijgt.
   */
  tight: boolean;
};

export type Person = { id: string; name: string };

type Data = Pick<SchoolData, "grid" | "teachers" | "classes" | "lessons">;

const byName = (a: Person, b: Person) => a.name.localeCompare(b.name, "nl");
const person = (t: Person): Person => ({ id: t.id, name: t.name || "Naamloos" });

/** Per lesuur (rij) en dag (kolom): wie kan niet, wie liever niet, en hoeveel leerkrachten en klassen er zijn. */
export function availabilityOverview(data: Data): SlotAvailability[][] {
  const teaching = new Set(data.lessons.flatMap((l) => l.teacher_ids));
  const learning = new Set(data.lessons.flatMap((l) => l.class_ids));
  // Alleen wie lesgeeft telt; zijn er nog geen lessen, dan iedereen (behalve begeleiders en therapeuten).
  const teachers = data.teachers.filter((t) => !isSupportStaff(t) && (teaching.size === 0 || teaching.has(t.id)));
  const classes = data.classes.filter((c) => learning.size === 0 || learning.has(c.id));
  return data.grid.periods.map((_, period) =>
    data.grid.days.map((_, day) => {
      const slot = { day, period };
      const closed = data.grid.closed.some((s) => sameSlot(s, slot));
      const notAvailable = teachers.filter((t) => t.unavailable.some((s) => sameSlot(s, slot))).map(person);
      const rather = teachers
        .filter((t) => !t.unavailable.some((s) => sameSlot(s, slot)) && t.wishes.some((w) => sameSlot(w.slot, slot)))
        .map(person);
      const available = closed ? 0 : teachers.length - notAvailable.length;
      const present = closed ? 0 : classes.filter((c) => !(c.unavailable ?? []).some((s) => sameSlot(s, slot))).length;
      return {
        slot,
        closed,
        notAvailable: notAvailable.sort(byName),
        rather: rather.sort(byName),
        available,
        classes: present,
        tight: !closed && teachers.length > 0 && present > available,
      };
    }),
  );
}

/** De lesuren waar minder leerkrachten kunnen dan er klassen op school zijn. */
export function tightSlots(overview: SlotAvailability[][]): SlotAvailability[] {
  return overview.flat().filter((s) => s.tight);
}
