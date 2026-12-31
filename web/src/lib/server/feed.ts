import "server-only";
import { scheduleOn } from "@/lib/approval";
import { FEED_DAYS_AHEAD, FEED_DAYS_BACK, feedEvents } from "@/lib/calendar-feed";
import { addDays, isoDate, parseIsoDate } from "@/lib/holidays";
import { oneOffIcs } from "@/lib/ical";
import { pruneMeetingPlan } from "@/lib/meetings";
import { myDay } from "@/lib/my-day";
import { pruneStagePlan } from "@/lib/stages";
import { dayIndexOf, emptyDay } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";
import { getDailySchoolData } from "./activities";
import { upcomingBookings } from "./bookings";
import { getCarePlan } from "./care";
import { listClassTests } from "./class-tests";
import { getCouncilPlan } from "./councils";
import { getDutyPlan } from "./duties";
import { getExamPlan } from "./exams";
import { getMeetingPlan } from "./meetings";
import { getParentEvening } from "./parent-evening";
import { listSchedules } from "./schools";
import { getStagePlan } from "./stages";
import { listSubstitutionDays } from "./substitutions";

/**
 * De agenda (.ics) van een leerkracht, van vorige week tot acht weken vooruit. `userId` is het account achter
 * het agenda-abonnement (voor de eigen reservaties); null voor een wenslink: dan zonder begeleiding en stages,
 * want wie de link vindt, mag geen leerlingen te zien krijgen. null als er niets te tonen is.
 */
export async function teacherFeed(input: { organizationId: string; schoolName: string; teacherId: string; userId: string | null }): Promise<string | null> {
  const { organizationId, teacherId, userId } = input;
  const stored = await getDailySchoolData(organizationId);
  if (!stored || !stored.data.teachers.some((t) => t.id === teacherId)) return null;
  const school = stored.data;
  const guest = userId === null;
  const today = parseIsoDate(dayOf(new Date()))!;
  const from = isoDate(addDays(today, -FEED_DAYS_BACK));
  const until = isoDate(addDays(today, FEED_DAYS_AHEAD));
  const [schedules, history, duties, care, councils, parentEvening, exams, meetings, bookings, tests, stages] = await Promise.all([
    listSchedules(organizationId),
    listSubstitutionDays(organizationId, from, until),
    getDutyPlan(organizationId),
    guest ? null : getCarePlan(organizationId),
    getCouncilPlan(organizationId),
    getParentEvening(organizationId),
    getExamPlan(organizationId),
    getMeetingPlan(organizationId),
    userId ? upcomingBookings(organizationId, userId, from) : [],
    listClassTests(organizationId, from, until),
    guest ? null : getStagePlan(organizationId),
  ]);
  const days = [];
  for (let i = -FEED_DAYS_BACK; i <= FEED_DAYS_AHEAD; i++) {
    const date = isoDate(addDays(today, i));
    if (dayIndexOf(school.grid, date) === null) continue;
    const schedule = scheduleOn(schedules, date);
    if (!schedule) continue;
    const row = history.find((h) => h.date === date);
    const day = row ? { absences: row.absences, substitutions: row.substitutions, duties: row.duties ?? [], covers: row.covers ?? [] } : emptyDay();
    days.push({
      date,
      day: myDay(school, schedule.placements, teacherId, date, {
        day,
        duties,
        care,
        bookings: bookings.filter((b) => b.date === date),
        councils,
        parentEvening,
        exams,
        activities: stored.activities,
        meetings: pruneMeetingPlan(school, meetings),
        tests,
        stages: stages ? pruneStagePlan(school, stages) : null,
        pupilsOut: false,
      }),
    });
  }
  const teacher = school.teachers.find((t) => t.id === teacherId)!;
  const result = oneOffIcs(`${input.schoolName}: ${teacher.name}`, feedEvents(school, days, teacherId), today);
  if (!result.ok) return null;
  // Vraag de agenda om geregeld opnieuw op te halen (Outlook en Apple volgen dit; Google kiest zelf).
  return result.ics.replace("METHOD:PUBLISH\r\n", "METHOD:PUBLISH\r\nREFRESH-INTERVAL;VALUE=DURATION:PT2H\r\nX-PUBLISHED-TTL:PT2H\r\n");
}

export function icsResponse(ics: string): Response {
  return new Response(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
