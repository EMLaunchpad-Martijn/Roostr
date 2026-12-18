import "server-only";
import { and, asc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { roomBooking, user } from "@/db/schema";
import type { Booking } from "@/lib/bookings";

const columns = {
  id: roomBooking.id,
  date: roomBooking.date,
  roomId: roomBooking.roomId,
  period: roomBooking.period,
  userId: roomBooking.userId,
  userName: user.name,
  note: roomBooking.note,
};

/** De reservaties van een school op één dag. */
export async function listBookings(organizationId: string, date: string): Promise<Booking[]> {
  return db
    .select(columns)
    .from(roomBooking)
    .innerJoin(user, eq(user.id, roomBooking.userId))
    .where(and(eq(roomBooking.organizationId, organizationId), eq(roomBooking.date, date)));
}

/** De reservaties van één collega vanaf vandaag, vroegste eerst. */
export async function upcomingBookings(organizationId: string, userId: string, today: string): Promise<Booking[]> {
  return db
    .select(columns)
    .from(roomBooking)
    .innerJoin(user, eq(user.id, roomBooking.userId))
    .where(and(eq(roomBooking.organizationId, organizationId), eq(roomBooking.userId, userId), gte(roomBooking.date, today)))
    .orderBy(asc(roomBooking.date), asc(roomBooking.period))
    .limit(50);
}

/** Bewaart een reservatie; false als het lokaal intussen al gereserveerd is. */
export async function insertBooking(organizationId: string, b: Omit<Booking, "id" | "userName">): Promise<boolean> {
  const rows = await db
    .insert(roomBooking)
    .values({ id: crypto.randomUUID(), organizationId, ...b })
    .onConflictDoNothing()
    .returning({ id: roomBooking.id });
  return rows.length > 0;
}

export async function getBooking(organizationId: string, id: string) {
  const rows = await db.select().from(roomBooking).where(and(eq(roomBooking.organizationId, organizationId), eq(roomBooking.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function deleteBooking(organizationId: string, id: string) {
  await db.delete(roomBooking).where(and(eq(roomBooking.organizationId, organizationId), eq(roomBooking.id, id)));
}
