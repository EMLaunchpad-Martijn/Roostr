// Lokalen reserveren: een collega boekt een lokaal dat op een dag en lesuur vrij is volgens het
// gepubliceerde rooster (bv. de computerklas voor een toets). Een klas op uitstap maakt haar lokaal vrij.
import type { CareRoomSlot } from "./care";
import type { SchoolData } from "./school-schema";
import { dayIndexOf, lessonsOn, schoolOpen } from "./substitutions";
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
  // Het lokaal is elke week op dit lesuur niet beschikbaar (bv. de sporthal van de gemeente).
  | { kind: "niet_beschikbaar" }
  | { kind: "vrij" };

export const MAX_BOOKING_NOTE = 80;

/** Wat er op een datum in elk lokaal gebeurt, per lesuur: sleutel `lokaal@lesuur`. */
export function roomUse(data: SchoolData, placements: Placement[], date: string, bookings: Booking[], care: CareRoomSlot[] = []): Map<string, RoomUse> {
  const out = new Map<string, RoomUse>();
  const classes = new Map(data.classes.map((c) => [c.id, c.name]));
  const day = dayIndexOf(data.grid, date);
  for (const room of data.rooms) {
    data.grid.periods.forEach((_, period) => {
      const closed = day !== null && (room.unavailable ?? []).some((s) => s.day === day && s.period === period);
      out.set(`${room.id}@${period}`, !schoolOpen(data, date, period) ? { kind: "dicht" } : closed ? { kind: "niet_beschikbaar" } : { kind: "vrij" });
    });
  }
  for (const { lesson, placement } of lessonsOn(data, placements, date)) {
    const key = `${placement.room_id}@${placement.period}`;
    if (!out.has(key)) continue;
    const text = `${lesson.subject} ${lesson.class_ids.map((c) => classes.get(c) ?? "?").join(", ")}`;
    const current = out.get(key);
    out.set(key, { kind: "les", text: current?.kind === "les" ? `${current.text} / ${text}` : text });
  }
  // Begeleiding in een vast lokaal (bv. het kinelokaal): bezet, met de begeleider maar zonder de leerling.
  for (const c of care) {
    const key = `${c.roomId}@${c.period}`;
    if (c.day !== day || out.get(key)?.kind !== "vrij" || (c.from && date < c.from) || (c.until && date > c.until)) continue;
    const staff = data.teachers.find((t) => t.id === c.staffId)?.name;
    out.set(key, { kind: "les", text: staff ? `Begeleiding (${staff})` : "Begeleiding" });
  }
  for (const b of bookings) {
    const key = `${b.roomId}@${b.period}`;
    if (b.date === date && out.get(key)?.kind === "vrij") out.set(key, { kind: "reservatie", booking: b });
  }
  return out;
}

/** Waarom dit lokaal op dit lesuur niet gereserveerd kan worden, of null als het kan. */
export function bookingProblem(data: SchoolData, placements: Placement[], date: string, roomId: string, period: number, bookings: Booking[], care: CareRoomSlot[] = []): string | null {
  const room = data.rooms.find((r) => r.id === roomId);
  if (!room) return "Dat lokaal bestaat niet meer.";
  if (period < 0 || period >= data.grid.periods.length) return "Dat lesuur bestaat niet.";
  const use = roomUse(data, placements, date, bookings, care).get(`${roomId}@${period}`);
  if (!use || use.kind === "dicht") return "Op dat lesuur is er geen les.";
  if (use.kind === "niet_beschikbaar") return `${room.name} is op dat lesuur elke week niet beschikbaar.`;
  if (use.kind === "les") return `${room.name} is dan bezet: ${use.text}.`;
  if (use.kind === "reservatie") return `${room.name} is dan al gereserveerd door ${use.booking.userName}.`;
  return null;
}

/** Hoeveel lokalen er op elk lesuur nog vrij zijn (om snel te zien wanneer er plaats is). */
export function freeCounts(use: Map<string, RoomUse>, data: Pick<SchoolData, "rooms" | "grid">): number[] {
  return data.grid.periods.map((_, period) => data.rooms.filter((r) => use.get(`${r.id}@${period}`)?.kind === "vrij").length);
}
