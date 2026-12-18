import "server-only";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { substitutionDay } from "@/db/schema";
import { addDays, isoDate, parseIsoDate } from "@/lib/holidays";
import type { SchoolData } from "@/lib/school-schema";
import type { DutyPlan } from "@/lib/duties";
import { emptyDay, mineFrom, type MineItem, type SubstitutionDay } from "@/lib/substitutions";
import type { Placement } from "@/lib/types";

/** De vervangingen van één dag, of een lege dag. */
export async function getSubstitutionDay(organizationId: string, date: string): Promise<SubstitutionDay> {
  const rows = await db
    .select({ absences: substitutionDay.absences, substitutions: substitutionDay.substitutions, duties: substitutionDay.duties, covers: substitutionDay.covers, moves: substitutionDay.moves })
    .from(substitutionDay)
    .where(and(eq(substitutionDay.organizationId, organizationId), eq(substitutionDay.date, date)))
    .limit(1);
  return rows[0] ?? emptyDay();
}

/** De dagen met afwezigen tussen `from` en `until` (beide inbegrepen), vroegste eerst. */
export async function listSubstitutionDays(organizationId: string, from: string, until: string) {
  return db
    .select({ date: substitutionDay.date, absences: substitutionDay.absences, substitutions: substitutionDay.substitutions, duties: substitutionDay.duties, covers: substitutionDay.covers, moves: substitutionDay.moves })
    .from(substitutionDay)
    .where(and(eq(substitutionDay.organizationId, organizationId), gte(substitutionDay.date, from), lte(substitutionDay.date, until)))
    .orderBy(asc(substitutionDay.date));
}

/** Bewaart een dag; een dag zonder afwezigen en zonder verschoven lessen of lokaalwissels wordt weggehaald. */
export async function storeSubstitutionDay(organizationId: string, date: string, day: SubstitutionDay, userId: string) {
  if (day.absences.length === 0 && (day.moves ?? []).length === 0) {
    await db.delete(substitutionDay).where(and(eq(substitutionDay.organizationId, organizationId), eq(substitutionDay.date, date)));
    return;
  }
  await db
    .insert(substitutionDay)
    .values({ organizationId, date, absences: day.absences, substitutions: day.substitutions, duties: day.duties ?? [], covers: day.covers ?? [], moves: day.moves ?? [], updatedBy: userId })
    .onConflictDoUpdate({
      target: [substitutionDay.organizationId, substitutionDay.date],
      set: { absences: day.absences, substitutions: day.substitutions, duties: day.duties ?? [], covers: day.covers ?? [], moves: day.moves ?? [], updatedBy: userId, updatedAt: new Date() },
    });
}

/** Wat de komende twee weken (vanaf `today`) aan de lessen van deze leerkracht verandert. */
export async function upcomingFor(
  organizationId: string,
  data: SchoolData,
  placements: Placement[],
  teacherId: string,
  today: string,
  plan: DutyPlan | null,
): Promise<MineItem[]> {
  const start = parseIsoDate(today);
  if (!start) return [];
  return mineFrom(data, placements, teacherId, await listSubstitutionDays(organizationId, today, isoDate(addDays(start, 14))), plan);
}
