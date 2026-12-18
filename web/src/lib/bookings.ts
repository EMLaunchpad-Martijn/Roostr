// Lokalen reserveren: een collega boekt een lokaal dat op een dag en lesuur vrij is volgens het
// gepubliceerde rooster (bv. de computerklas voor een toets). Een klas op uitstap maakt haar lokaal vrij.
import type { SchoolData } from "./school-schema";
import { lessonsOn, schoolOpen } from "./substitutions";
import type { Placement } from "./types";

export type Booking = {
  id: string;
  date: string;
  roomId: string;
  period: number;
  userId: string;
  userName: string;
  note: string;
};

export type RoomUse =
  | { kind: "les"; text: string }
  | { kind: "reservatie"; booking: Booking }
  | { kind: "dicht" }
  | { kind: "vrij" };

export const MAX_BOOKING_NOTE = 80;

/** Wat er op een datum in elk lokaal gebeurt, per lesuur: sleutel `lokaal@lesuur`. */
export function roomUse(data: SchoolData, placements: Placement[], date: string, bookings: Booking[]): Map<string, RoomUse> {
  const out = new Map<string, RoomUse>();
  const classes = new Map(data.classes.map((c) => [c.id, c.name]));
  for (const room of data.rooms) {
    data.grid.periods.forEach((_, period) => {
      out.set(`${room.id}@${period}`, schoolOpen(data, date, period) ? { kind: "vrij" } : { kind: "dicht" });
    });
  }
  for (const { lesson, placement } of lessonsOn(data, placements, date)) {
    const key = `${placement.room_id}@${placement.period}`;
    if (!out.has(key)) continue;
    const text = `${lesson.subject} ${lesson.class_ids.map((c) => classes.get(c) ?? "?").join(", ")}`;
    const current = out.get(key);
    out.set(key, { kind: "les", text: current?.kind === "les" ? `${current.text} / ${text}` : text });
  }
  for (const b of bookings) {
    const key = `${b.roomId}@${b.period}`;
    if (b.date === date && out.get(key)?.kind === "vrij") out.set(key, { kind: "reservatie", booking: b });
  }
  return out;
}

/** Waarom dit lokaal op dit lesuur niet gereserveerd kan worden, of null als het kan. */
export function bookingProblem(data: SchoolData, placements: Placement[], date: string, roomId: string, period: number, bookings: Booking[]): string | null {
  const room = data.rooms.find((r) => r.id === roomId);
  if (!room) return "Dat lokaal bestaat niet meer.";
  if (period < 0 || period >= data.grid.periods.length) return "Dat lesuur bestaat niet.";
  const use = roomUse(data, placements, date, bookings).get(`${roomId}@${period}`);
  if (!use || use.kind === "dicht") return "Op dat lesuur is er geen les.";
  if (use.kind === "les") return `${room.name} is dan bezet: ${use.text}.`;
  if (use.kind === "reservatie") return `${room.name} is dan al gereserveerd door ${use.booking.userName}.`;
  return null;
}

/** Hoeveel lokalen er op elk lesuur nog vrij zijn (om snel te zien wanneer er plaats is). */
export function freeCounts(use: Map<string, RoomUse>, data: Pick<SchoolData, "rooms" | "grid">): number[] {
  return data.grid.periods.map((_, period) => data.rooms.filter((r) => use.get(`${r.id}@${period}`)?.kind === "vrij").length);
}
