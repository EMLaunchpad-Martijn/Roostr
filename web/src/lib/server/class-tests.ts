import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { classTest, classTestLimit } from "@/db/schema";
import { defaultTestLimits, type ClassTest, type ClassTestInput, type TestLimits } from "@/lib/class-tests";

const columns = {
  id: classTest.id,
  date: classTest.date,
  period: classTest.period,
  classIds: classTest.classIds,
  subject: classTest.subject,
  kind: classTest.kind,
  title: classTest.title,
  teacherId: classTest.teacherId,
};

/** De toetsen en taken tussen twee datums (beide inbegrepen). */
export async function listClassTests(organizationId: string, from: string, until: string): Promise<(ClassTest & { createdBy: string | null })[]> {
  return db
    .select({ ...columns, createdBy: classTest.createdBy })
    .from(classTest)
    .where(and(eq(classTest.organizationId, organizationId), gte(classTest.date, from), lte(classTest.date, until)))
    .orderBy(asc(classTest.date), asc(classTest.createdAt));
}

export async function getClassTest(organizationId: string, id: string) {
  const rows = await db
    .select({ ...columns, createdBy: classTest.createdBy })
    .from(classTest)
    .where(and(eq(classTest.organizationId, organizationId), eq(classTest.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function insertClassTest(organizationId: string, userId: string, test: ClassTestInput): Promise<string> {
  const id = randomUUID();
  await db.insert(classTest).values({ id, organizationId, createdBy: userId, ...test });
  return id;
}

export async function deleteClassTest(organizationId: string, id: string) {
  await db.delete(classTest).where(and(eq(classTest.organizationId, organizationId), eq(classTest.id, id)));
}

export async function getTestLimits(organizationId: string): Promise<TestLimits> {
  const rows = await db
    .select({ perDay: classTestLimit.perDay, perWeek: classTestLimit.perWeek, freePeriods: classTestLimit.freePeriods })
    .from(classTestLimit).where(eq(classTestLimit.organizationId, organizationId)).limit(1);
  return rows[0] ?? defaultTestLimits;
}

export async function saveTestLimits(organizationId: string, limits: TestLimits) {
  await db
    .insert(classTestLimit)
    .values({ organizationId, ...limits })
    .onConflictDoUpdate({ target: classTestLimit.organizationId, set: { ...limits, updatedAt: new Date() } });
}
