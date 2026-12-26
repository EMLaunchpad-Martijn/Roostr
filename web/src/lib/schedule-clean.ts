import type { Pin, Placement, Score } from "./types";

// Een bewaarde roosterversie komt van de browser (of uit een back-up): alleen wat de vorm heeft van een
// rooster wordt bewaard. Of een les of lokaal nog bestaat, kijkt de rest van Roostr na bij het tonen.

export const MAX_PLACEMENTS = 5000;
const MAX_ID = 100;
const MAX_INDEX = 15;

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= MAX_ID;
// Een lokaal mag leeg zijn (een les zonder lokaal), maar is altijd tekst.
const isRoom = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_ID;
const isIndex = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_INDEX;

type Clean<T> = { ok: true; value: T } | { ok: false; error: string };

export function cleanPlacements(input: unknown): Clean<Placement[]> {
  if (!Array.isArray(input)) return { ok: false, error: "Het rooster kon niet gelezen worden." };
  if (input.length > MAX_PLACEMENTS) return { ok: false, error: `Een rooster heeft hoogstens ${MAX_PLACEMENTS} lesuren.` };
  const value: Placement[] = [];
  for (const raw of input) {
    const p = (raw ?? {}) as Record<string, unknown>;
    if (!isId(p.lesson_id) || !isIndex(p.day) || !isIndex(p.period) || !isRoom(p.room_id)) {
      return { ok: false, error: "Het rooster bevat een lesuur dat niet klopt." };
    }
    value.push({ lesson_id: p.lesson_id, day: p.day, period: p.period, room_id: p.room_id });
  }
  return { ok: true, value };
}

export function cleanPins(input: unknown): Clean<Pin[]> {
  if (input === undefined || input === null) return { ok: true, value: [] };
  if (!Array.isArray(input) || input.length > MAX_PLACEMENTS) return { ok: false, error: "De vastgezette lessen konden niet gelezen worden." };
  const value: Pin[] = [];
  for (const raw of input) {
    const p = (raw ?? {}) as Record<string, unknown>;
    const slot = (p.slot ?? {}) as Record<string, unknown>;
    if (!isId(p.lesson_id) || !isIndex(slot.day) || !isIndex(slot.period)) return { ok: false, error: "Een vastgezette les klopt niet." };
    if (p.room_id !== undefined && p.room_id !== null && !isId(p.room_id)) return { ok: false, error: "Een vastgezette les klopt niet." };
    value.push({ lesson_id: p.lesson_id, slot: { day: slot.day, period: slot.period }, ...(isId(p.room_id) ? { room_id: p.room_id } : {}) });
  }
  return { ok: true, value };
}

/** De strafpunten van een rooster: alleen getallen, de rest valt weg. Geen geldige score: null. */
export function cleanScore(input: unknown): Score | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const [key, v] of Object.entries(raw).slice(0, 40)) {
    if (/^[a-z][a-z_]{0,39}$/.test(key) && typeof v === "number" && Number.isFinite(v)) out[key] = v;
  }
  return typeof out.penalty === "number" ? (out as unknown as Score) : null;
}

export function cleanScheduleInput(input: { placements: unknown; pins: unknown; score: unknown }): Clean<{ placements: Placement[]; pins: Pin[]; score: Score | null }> {
  const placements = cleanPlacements(input.placements);
  if (!placements.ok) return placements;
  const pins = cleanPins(input.pins);
  if (!pins.ok) return pins;
  return { ok: true, value: { placements: placements.value, pins: pins.value, score: cleanScore(input.score) } };
}
