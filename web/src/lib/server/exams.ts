import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { examPlan } from "@/db/schema";
import { emptyExamPlan, type ExamPlan } from "@/lib/exams";

/** Het examenrooster van een school, of een leeg. */
export async function getExamPlan(organizationId: string): Promise<ExamPlan> {
  const rows = await db.select({ plan: examPlan.plan }).from(examPlan).where(eq(examPlan.organizationId, organizationId)).limit(1);
  return rows[0]?.plan ?? emptyExamPlan();
}

export async function storeExamPlan(organizationId: string, plan: ExamPlan, userId: string) {
  await db
    .insert(examPlan)
    .values({ organizationId, plan, updatedBy: userId })
    .onConflictDoUpdate({ target: examPlan.organizationId, set: { plan, updatedBy: userId, updatedAt: new Date() } });
}
