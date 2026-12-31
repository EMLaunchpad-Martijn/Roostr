import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, or } from "drizzle-orm";
import { db } from "@/db";
import { lessonSwap } from "@/db/schema";
import type { LessonSwap, SwapStatus } from "@/lib/lesson-swaps";

const columns = {
  id: lessonSwap.id,
  date: lessonSwap.date,
  fromTeacherId: lessonSwap.fromTeacherId,
  fromLessonId: lessonSwap.fromLessonId,
  fromPeriod: lessonSwap.fromPeriod,
  toTeacherId: lessonSwap.toTeacherId,
  toLessonId: lessonSwap.toLessonId,
  toPeriod: lessonSwap.toPeriod,
  status: lessonSwap.status,
};

export async function getSwap(organizationId: string, id: string): Promise<LessonSwap | null> {
  const rows = await db.select(columns).from(lessonSwap).where(and(eq(lessonSwap.organizationId, organizationId), eq(lessonSwap.id, id))).limit(1);
  return rows[0] ?? null;
}

/** De ruilvragen van deze leerkracht (gevraagd of gekregen) vanaf een datum, vroegste eerst. */
export async function listSwapsOf(organizationId: string, teacherId: string, fromDate: string): Promise<LessonSwap[]> {
  return db
    .select(columns)
    .from(lessonSwap)
    .where(
      and(
        eq(lessonSwap.organizationId, organizationId),
        gte(lessonSwap.date, fromDate),
        or(eq(lessonSwap.fromTeacherId, teacherId), eq(lessonSwap.toTeacherId, teacherId)),
      ),
    )
    .orderBy(asc(lessonSwap.date), asc(lessonSwap.createdAt));
}

/** De ruilvragen van één dag (voor de roostermaker bij de vervangingen). */
export async function listSwapsOn(organizationId: string, date: string): Promise<LessonSwap[]> {
  return db
    .select(columns)
    .from(lessonSwap)
    .where(and(eq(lessonSwap.organizationId, organizationId), eq(lessonSwap.date, date)))
    .orderBy(asc(lessonSwap.createdAt));
}

export async function insertSwap(organizationId: string, userId: string, swap: Omit<LessonSwap, "id" | "status">): Promise<string> {
  const id = randomUUID();
  await db.insert(lessonSwap).values({ id, organizationId, fromUserId: userId, ...swap, status: "gevraagd" });
  return id;
}

/** Zet de status, maar alleen als ze nog `expected` is. Geeft terug of het lukte (tegen twee keer antwoorden). */
export async function setSwapStatus(organizationId: string, id: string, expected: SwapStatus, status: SwapStatus, userId: string): Promise<boolean> {
  const rows = await db
    .update(lessonSwap)
    .set({ status, answeredBy: userId, answeredAt: new Date() })
    .where(and(eq(lessonSwap.organizationId, organizationId), eq(lessonSwap.id, id), eq(lessonSwap.status, expected)))
    .returning({ id: lessonSwap.id });
  return rows.length > 0;
}
