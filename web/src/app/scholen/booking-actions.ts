"use server";

import { scheduleOn } from "@/lib/approval";
import { revalidatePath } from "next/cache";
import { bookingProblem, MAX_BOOKING_NOTE } from "@/lib/bookings";
import { careRoomSlots, pruneCarePlan } from "@/lib/care";
import { parseIsoDate } from "@/lib/holidays";
import { can } from "@/lib/permissions";
import { authorize } from "@/lib/server/authorize";
import { deleteBooking, getBooking, insertBooking, listBookings } from "@/lib/server/bookings";
import { getCarePlan } from "@/lib/server/care";
import { listSchedules } from "@/lib/server/schools";
import { getDailySchoolData } from "@/lib/server/activities";
import { dayOf } from "@/lib/wish-period";
import type { ActionResult } from "./actions";

/** Reserveert een vrij lokaal voor één lesuur. Elk lid van de school mag reserveren. */
export async function bookRoom(organizationId: string, date: string, roomId: string, period: number, note: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  if (!parseIsoDate(date)) return { ok: false, error: "Die datum bestaat niet." };
  if (date < dayOf(new Date())) return { ok: false, error: "Een dag in het verleden kan je niet meer reserveren." };
  if (!Number.isInteger(period)) return { ok: false, error: "Dat lesuur bestaat niet." };
  const stored = await getDailySchoolData(organizationId);
  if (!stored) return { ok: false, error: "Deze school heeft nog geen gegevens." };
  const published = scheduleOn(await listSchedules(organizationId), date);
  if (!published) return { ok: false, error: "Er is nog geen gepubliceerd rooster." };
  const care = careRoomSlots(pruneCarePlan(stored.data, await getCarePlan(organizationId)));
  const problem = bookingProblem(stored.data, published.placements, date, roomId, period, await listBookings(organizationId, date), care);
  if (problem) return { ok: false, error: problem };
  const clean = typeof note === "string" ? note.trim().slice(0, MAX_BOOKING_NOTE) : "";
  const saved = await insertBooking(organizationId, { date, roomId, period, userId: ok.session.user.id, note: clean });
  if (!saved) return { ok: false, error: "Iemand anders was je net voor: dat lokaal is intussen gereserveerd." };
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}

/** Haalt een reservatie weg: wie ze maakte, of wie het rooster regelt (beheerder, roostermaker, directie). */
export async function cancelBooking(organizationId: string, id: string): Promise<ActionResult> {
  const ok = await authorize(organizationId, "rooster", "lezen");
  if (!ok) return { ok: false, error: "Je bent geen lid van deze school." };
  const booking = await getBooking(organizationId, id);
  if (!booking) return { ok: true };
  if (booking.userId !== ok.session.user.id && !can(ok.membership.role, "rooster", "publiceren")) {
    return { ok: false, error: "Alleen wie reserveerde of wie het rooster regelt, kan een reservatie weghalen." };
  }
  await deleteBooking(organizationId, id);
  revalidatePath(`/scholen/${organizationId}`, "layout");
  return { ok: true };
}
