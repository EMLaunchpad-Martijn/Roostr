import "server-only";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { member, organization, schedule, scheduleComment, schoolData } from "@/db/schema";
import { demoSchool } from "@/lib/demo";
import type { ScheduleStatus } from "@/lib/approval";
import type { School } from "@/lib/types";

export type SchoolSummary = { id: string; name: string; role: string };

export async function listSchools(userId: string): Promise<SchoolSummary[]> {
  return db
    .select({ id: organization.id, name: organization.name, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(organization.name);
}

/** Een lege school met de standaard Vlaamse dagindeling (zie docs/aannames.md). */
export function emptySchoolData(): Omit<School, "name"> {
  return { grid: structuredClone(demoSchool.grid), teachers: [], classes: [], rooms: [], lessons: [] };
}

export function demoSchoolData(): Omit<School, "name"> {
  const { grid, teachers, classes, rooms, lessons } = structuredClone(demoSchool);
  return { grid, teachers, classes, rooms, lessons };
}

export async function getSchoolData(organizationId: string) {
  const rows = await db.select().from(schoolData).where(eq(schoolData.organizationId, organizationId)).limit(1);
  return rows[0] ?? null;
}

export type ScheduleSummary = {
  id: string;
  name: string;
  status: ScheduleStatus;
  createdAt: string;
  dataVersion: number;
};

/**
 * Het rooster dat vóór `currentId` gepubliceerd was (uit de geschiedenis van het publiceren), als die
 * versie nog bestaat. Zo zegt Roostr wat er voor een leerkracht verandert met het nieuwe rooster.
 */
export async function previousPublished(organizationId: string, currentId: string) {
  const rows = await db
    .select({ placements: schedule.placements, name: schedule.name, id: schedule.id })
    .from(scheduleComment)
    .innerJoin(schedule, eq(schedule.id, scheduleComment.scheduleId))
    .where(and(eq(scheduleComment.organizationId, organizationId), eq(scheduleComment.kind, "gepubliceerd"), ne(scheduleComment.scheduleId, currentId)))
    .orderBy(desc(scheduleComment.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function listSchedules(organizationId: string) {
  return db
    .select()
    .from(schedule)
    .where(eq(schedule.organizationId, organizationId))
    .orderBy(desc(schedule.createdAt));
}
