import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { meetingPlan } from "@/db/schema";
import { emptyMeetingPlan, type MeetingPlan } from "@/lib/meetings";

/** Het overleg (MDO, klasteam, vakgroep) van een school, of een leeg plan. */
export async function getMeetingPlan(organizationId: string): Promise<MeetingPlan> {
  const rows = await db.select({ meetings: meetingPlan.meetings }).from(meetingPlan).where(eq(meetingPlan.organizationId, organizationId)).limit(1);
  return rows[0] ? { meetings: rows[0].meetings } : emptyMeetingPlan();
}

export async function storeMeetingPlan(organizationId: string, plan: MeetingPlan, userId: string) {
  await db
    .insert(meetingPlan)
    .values({ organizationId, meetings: plan.meetings, updatedBy: userId })
    .onConflictDoUpdate({ target: meetingPlan.organizationId, set: { meetings: plan.meetings, updatedBy: userId, updatedAt: new Date() } });
}
