// Meldingen als de begeleiding verandert: voor de begeleider (de eigen uren) en voor de klastitularis (de
// leerlingen van de klas). Een melding kan als pushbericht op een vergrendeld scherm verschijnen: daarom
// noemt ze nooit een leerling, alleen de klas en de lesuren.
import type { CarePlan, CareItem } from "./care";
import type { SchoolData } from "./school-schema";
import { studentKey } from "./students";
import type { Placement } from "./types";

const ord = (n: number) => `${n}${n === 1 || n === 8 || n >= 20 ? "ste" : "de"}`;

/** Alles wat voor de klas of de begeleider telt van één begeleiding, om te zien of ze veranderde. */
function signature(plan: CarePlan, item: CareItem): string {
  const slots = plan.slots
    .filter((s) => s.itemId === item.id)
    .map((s) => `${s.day}-${s.period}`)
    .sort();
  return JSON.stringify([item.staffId, [...item.classIds].sort(), slots, !!item.inClass, item.from ?? "", item.until ?? ""]);
}

/** De uren van één begeleider: "dag-lesuur" -> de klassen. */
function staffSlots(data: Pick<SchoolData, "classes">, plan: CarePlan, staffId: string): Map<string, string> {
  const items = new Map(plan.items.filter((i) => i.staffId === staffId).map((i) => [i.id, i]));
  const out = new Map<string, string>();
  for (const s of plan.slots) {
    const item = items.get(s.itemId);
    if (!item) continue;
    const key = `${s.day}-${s.period}`;
    const names = item.classIds.map((c) => data.classes.find((k) => k.id === c)?.name ?? "?").join(" en ");
    out.set(key, out.has(key) ? `${out.get(key)}, ${names}` : names);
  }
  return out;
}

/**
 * Per leerkracht (id uit de gegevens) de tekst van een melding over wat er tussen `before` en `after` aan de
 * begeleiding veranderde: de eigen uren als begeleider, en hoeveel leerlingen van de eigen klas het aangaat als
 * klastitularis, en voor wie les geeft op een lesuur dat een leerling voortaan (of niet meer) uit de klas is
 * (volgens `placements`, het gepubliceerde rooster). Leerkrachten voor wie niets verandert, staan er niet in. Een
 * nieuwe begeleiding zonder uren telt nog niet mee.
 */
export function careChangeNotes(data: Pick<SchoolData, "classes" | "grid" | "lessons">, before: CarePlan, after: CarePlan, placements: Placement[] = []): Map<string, string> {
  const slotName = (key: string) => {
    const [day, period] = key.split("-").map(Number);
    return `${(data.grid.days[day] ?? "").toLowerCase()} ${ord(period + 1)} lesuur`;
  };
  const hasSlots = (plan: CarePlan, item: CareItem) => plan.slots.some((s) => s.itemId === item.id);
  const oldItems = new Map(before.items.map((i) => [i.id, i]));
  const newItems = new Map(after.items.map((i) => [i.id, i]));
  // De begeleidingen die veranderden (met uren voor of na).
  const changed: CareItem[] = [];
  for (const id of new Set([...oldItems.keys(), ...newItems.keys()])) {
    const a = oldItems.get(id);
    const b = newItems.get(id);
    if (!(a && hasSlots(before, a)) && !(b && hasSlots(after, b))) continue;
    if (a && b && signature(before, a) === signature(after, b)) continue;
    if (a) changed.push(a);
    if (b && b !== a) changed.push(b);
  }
  const notes = new Map<string, string[]>();
  const add = (teacherId: string, text: string) => notes.set(teacherId, [...(notes.get(teacherId) ?? []), text]);

  // De begeleider: welke lesuren erbij komen en welke wegvallen.
  for (const staffId of new Set(changed.map((i) => i.staffId))) {
    const was = staffSlots(data, before, staffId);
    const now = staffSlots(data, after, staffId);
    const order = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
    const added = [...now.keys()].filter((k) => !was.has(k) || was.get(k) !== now.get(k)).sort(order);
    const removed = [...was.keys()].filter((k) => !now.has(k) || was.get(k) !== now.get(k)).sort(order);
    if (added.length + removed.length === 0) add(staffId, "Je begeleiding werd aangepast.");
    else if (added.length + removed.length > 4) {
      const parts = [added.length > 0 ? `${added.length} ${added.length === 1 ? "lesuur" : "lesuren"} erbij` : "", removed.length > 0 ? `${removed.length} weg` : ""].filter(Boolean);
      add(staffId, `Je begeleiding verandert: ${parts.join(", ")}.`);
    } else {
      const parts = [
        added.length > 0 ? `erbij ${added.map((k) => `${slotName(k)} (${now.get(k)})`).join(", ")}` : "",
        removed.length > 0 ? `weg ${removed.map((k) => `${slotName(k)} (${was.get(k)})`).join(", ")}` : "",
      ].filter(Boolean);
      add(staffId, `Je begeleiding verandert: ${parts.join("; ")}.`);
    }
  }

  // De klastitularis: hoeveel leerlingen van de klas het aangaat, zonder ze te noemen.
  for (const c of data.classes) {
    if (!c.titular_id) continue;
    const pupils = new Set(changed.filter((i) => i.classIds.includes(c.id)).map((i) => studentKey(i.label)));
    if (pupils.size === 0) continue;
    add(c.titular_id, `De begeleiding van ${pupils.size === 1 ? "een leerling" : `${pupils.size} leerlingen`} uit ${c.name} verandert.`);
  }
  // Wie les geeft op een lesuur dat een leerling voortaan (of niet meer) bij begeleiding buiten de klas is.
  const outside = (plan: CarePlan) => {
    const items = new Map(plan.items.filter((i) => !i.inClass).map((i) => [i.id, i]));
    const out = new Set<string>();
    for (const s of plan.slots) for (const c of items.get(s.itemId)?.classIds ?? []) out.add(`${s.day}-${s.period}@${c}`);
    return out;
  };
  const wasOut = outside(before);
  const nowOut = outside(after);
  const lessons = new Map(data.lessons.map((l) => [l.id, l]));
  const className = (id: string) => data.classes.find((k) => k.id === id)?.name ?? "?";
  const lessonNotes = new Map<string, { added: string[]; removed: string[] }>();
  for (const [set, other, kind] of [
    [nowOut, wasOut, "added"],
    [wasOut, nowOut, "removed"],
  ] as const) {
    for (const key of set) {
      if (other.has(key)) continue;
      const [slot, classId] = key.split("@");
      const [day, period] = slot.split("-").map(Number);
      for (const p of placements) {
        const lesson = lessons.get(p.lesson_id);
        if (p.day !== day || p.period !== period || !lesson?.class_ids.includes(classId)) continue;
        for (const t of lesson.teacher_ids) {
          const entry = lessonNotes.get(t) ?? { added: [], removed: [] };
          const text = `${slotName(slot)} (${lesson.subject} ${className(classId)})`;
          if (!entry[kind].includes(text)) entry[kind].push(text);
          lessonNotes.set(t, entry);
        }
      }
    }
  }
  for (const [t, { added, removed }] of lessonNotes) {
    if (added.length > 0) add(t, `Een leerling is voortaan bij begeleiding tijdens je les: ${added.join(", ")}.`);
    if (removed.length > 0) add(t, `Niet meer bij begeleiding tijdens je les: ${removed.join(", ")}.`);
  }
  return new Map([...notes].map(([id, texts]) => [id, `${texts.join(" ")} Kijk bij Begeleiding.`]));
}
