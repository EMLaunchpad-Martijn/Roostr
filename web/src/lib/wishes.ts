// Wensen die een leerkracht zelf doorgeeft: nakijken, samenvatten en overnemen.
import type { SchoolData } from "./school-schema";
import type { Slot, Teacher, TimeGrid, Wish } from "./types";

export type WishInput = { unavailable: Slot[]; wishes: Wish[]; note: string };

const key = (s: Slot) => `${s.day}-${s.period}`;

function isSlot(value: unknown): value is Slot {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  return Number.isInteger(s.day) && Number.isInteger(s.period) && (s.day as number) >= 0 && (s.period as number) >= 0;
}

/**
 * Maakt wat een leerkracht instuurt veilig om te bewaren: alleen lesuren die in de
 * dagindeling bestaan en open zijn, elk lesuur één keer, en "kan niet" gaat voor op
 * "liever niet". Geeft een melding terug als de invoer niet te lezen is.
 */
export function cleanWishInput(grid: TimeGrid, input: unknown): { ok: true; value: WishInput } | { ok: false; error: string } {
  const bad = { ok: false as const, error: "De wensen konden niet gelezen worden." };
  if (!input || typeof input !== "object") return bad;
  const raw = input as Record<string, unknown>;
  if (!Array.isArray(raw.unavailable) || !Array.isArray(raw.wishes)) return bad;
  if (raw.unavailable.length > 500 || raw.wishes.length > 500) return bad;
  const closed = new Set(grid.closed.map(key));
  const open = (s: Slot) => s.day < grid.days.length && s.period < grid.periods.length && !closed.has(key(s));

  const unavailable = new Map<string, Slot>();
  for (const s of raw.unavailable) {
    if (!isSlot(s)) return bad;
    if (open(s)) unavailable.set(key(s), { day: s.day, period: s.period });
  }
  const wishes = new Map<string, Wish>();
  for (const w of raw.wishes) {
    const slot = (w as { slot?: unknown } | null)?.slot;
    if (!isSlot(slot)) return bad;
    const weight = Number((w as { weight?: unknown }).weight);
    if (!open(slot) || unavailable.has(key(slot))) continue;
    wishes.set(key(slot), {
      slot: { day: slot.day, period: slot.period },
      weight: Number.isFinite(weight) ? Math.min(10, Math.max(1, Math.round(weight))) : 3,
    });
  }
  const note = typeof raw.note === "string" ? raw.note.trim().slice(0, 500) : "";
  const total = grid.days.length * grid.periods.length - closed.size;
  if (unavailable.size >= total && total > 0) {
    return { ok: false, error: "Je hebt elk lesuur als niet beschikbaar aangeduid. Laat minstens enkele lesuren vrij." };
  }
  return { ok: true, value: { unavailable: [...unavailable.values()], wishes: [...wishes.values()], note } };
}

/** Zet de doorgegeven wensen in de gegevens van die leerkracht. Null als de leerkracht niet meer bestaat. */
export function applyWishes(data: SchoolData, teacherId: string, input: Pick<WishInput, "unavailable" | "wishes">): SchoolData | null {
  if (!data.teachers.some((t) => t.id === teacherId)) return null;
  return {
    ...data,
    teachers: data.teachers.map((t) => (t.id === teacherId ? { ...t, unavailable: input.unavailable, wishes: input.wishes } : t)),
  };
}

/** "3 lesuren niet beschikbaar, 2 liever niet" of "altijd beschikbaar". */
export function summarizeAvailability(value: Pick<Teacher, "unavailable" | "wishes">): string {
  const parts = [
    value.unavailable.length > 0 ? `${value.unavailable.length} ${value.unavailable.length === 1 ? "lesuur" : "lesuren"} niet beschikbaar` : null,
    value.wishes.length > 0 ? `${value.wishes.length} liever niet` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "altijd beschikbaar";
}

/** Is er iets veranderd tegenover wat nu in de gegevens staat? */
export function sameAvailability(a: Pick<Teacher, "unavailable" | "wishes">, b: Pick<Teacher, "unavailable" | "wishes">): boolean {
  const set = (v: Pick<Teacher, "unavailable" | "wishes">) =>
    [...v.unavailable.map((s) => `n${key(s)}`), ...v.wishes.map((w) => `w${key(w.slot)}`)].sort().join(",");
  return set(a) === set(b);
}

const words = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(mevr|mevrouw|dhr|de heer|meneer|juf|meester)\b\.?/g, " ")
    .split(/[^a-z]+/)
    .filter((w) => w.length > 1);

/**
 * Welke leerkracht uit de gegevens hoort bij dit lid? Alleen als precies één
 * leerkracht past: dezelfde naam, of dezelfde familienaam ("Mevr. Peeters" en "An Peeters").
 */
export function suggestTeacher(memberName: string, teachers: Pick<Teacher, "id" | "name">[]): string | null {
  const member = words(memberName);
  if (member.length === 0) return null;
  const matches = teachers.filter((t) => {
    const teacher = words(t.name);
    return teacher.length > 0 && teacher.every((w) => member.includes(w));
  });
  return matches.length === 1 ? matches[0].id : null;
}
