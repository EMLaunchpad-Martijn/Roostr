import "server-only";
import { scheduleOn } from "@/lib/approval";
import type { ActivityPlan } from "@/lib/activities";
import { pruneMeetingPlan } from "@/lib/meetings";
import { classToday, myDay, type MyDay } from "@/lib/my-day";
import { pruneCarePlan, titularClassIds } from "@/lib/care";
import type { SchoolData } from "@/lib/school-schema";
import { listBookings } from "./bookings";
import { getCarePlan } from "./care";
import { getCouncilPlan } from "./councils";
import { getDutyPlan } from "./duties";
import { getExamPlan } from "./exams";
import { getMeetingPlan } from "./meetings";
import { getParentEvening } from "./parent-evening";
import { listSchedules } from "./schools";
import { getSubstitutionDay } from "./substitutions";
import { listClassTests } from "./class-tests";
import { listTeacherLinks } from "./teachers";
import { getStagePlan } from "./stages";
import { pruneStagePlan } from "@/lib/stages";

/**
 * De dag van één leerkracht op elk van deze datums, met het rooster dat op die datum geldt (ook na een
 * roosterwissel). null voor een datum zonder gepubliceerd rooster.
 */
export async function myDays(
  organizationId: string,
  school: SchoolData,
  activities: ActivityPlan | null,
  teacherId: string,
  dates: string[],
): Promise<Map<string, MyDay | null>> {
  const sorted = [...dates].sort();
  const [schedules, links, duties, care, councils, parentEvening, exams, meetings, tests, stages] = await Promise.all([
    listSchedules(organizationId),
    listTeacherLinks(organizationId),
    getDutyPlan(organizationId),
    getCarePlan(organizationId),
    getCouncilPlan(organizationId),
    getParentEvening(organizationId),
    getExamPlan(organizationId),
    getMeetingPlan(organizationId),
    sorted.length ? listClassTests(organizationId, sorted[0], sorted[sorted.length - 1]) : Promise.resolve([]),
    getStagePlan(organizationId),
  ]);
  const userIds = new Set(links.filter((l) => l.teacherId === teacherId).map((l) => l.userId));
  const prunedMeetings = pruneMeetingPlan(school, meetings);
  const prunedStages = pruneStagePlan(school, stages);
  const myClassIds = titularClassIds(school, teacherId);
  const prunedCare = pruneCarePlan(school, care);
  const out = new Map<string, MyDay | null>();
  await Promise.all(
    dates.map(async (date) => {
      const published = scheduleOn(schedules, date);
      if (!published) {
        out.set(date, null);
        return;
      }
      const [substitutionDay, bookings] = await Promise.all([getSubstitutionDay(organizationId, date), listBookings(organizationId, date)]);
      const day = myDay(school, published.placements, teacherId, date, {
        day: substitutionDay,
        duties,
        care,
        bookings: bookings.filter((b) => userIds.has(b.userId)),
        councils,
        parentEvening,
        exams,
        activities,
        meetings: prunedMeetings,
        tests,
        stages: prunedStages,
      });
      // De klastitularis ziet per dag wie van de klas er (een tijd) niet in de klas is.
      if (myClassIds.length > 0 && !day.closed) day.classPupils = classToday(school, myClassIds, date, { care: prunedCare, stages: prunedStages, absences: substitutionDay.absences });
      out.set(date, day);
    }),
  );
  return out;
}

/**
 * De week van een leerkracht zonder account, achter de wenslink. Zoals het agenda-abonnement: geen leerlingen
 * (geen begeleiding, geen stages, niemand uit de klas), geen reservaties van een account.
 */
export async function guestDays(
  organizationId: string,
  school: SchoolData,
  activities: ActivityPlan | null,
  teacherId: string,
  dates: string[],
): Promise<Map<string, MyDay | null>> {
  const sorted = [...dates].sort();
  const [schedules, duties, councils, parentEvening, exams, meetings, tests] = await Promise.all([
    listSchedules(organizationId),
    getDutyPlan(organizationId),
    getCouncilPlan(organizationId),
    getParentEvening(organizationId),
    getExamPlan(organizationId),
    getMeetingPlan(organizationId),
    sorted.length ? listClassTests(organizationId, sorted[0], sorted[sorted.length - 1]) : Promise.resolve([]),
  ]);
  const prunedMeetings = pruneMeetingPlan(school, meetings);
  const out = new Map<string, MyDay | null>();
  await Promise.all(
    dates.map(async (date) => {
      const published = scheduleOn(schedules, date);
      if (!published) {
        out.set(date, null);
        return;
      }
      const substitutionDay = await getSubstitutionDay(organizationId, date);
      out.set(
        date,
        myDay(school, published.placements, teacherId, date, {
          day: substitutionDay,
          duties,
          care: null,
          bookings: [],
          councils,
          parentEvening,
          exams,
          activities,
          meetings: prunedMeetings,
          tests,
          stages: null,
          pupilsOut: false,
        }),
      );
    }),
  );
  return out;
}
