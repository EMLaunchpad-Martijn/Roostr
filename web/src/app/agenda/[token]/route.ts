// Het agenda-abonnement van een leerkracht: een geheime link (/agenda/<sleutel>.ics) die Outlook, Google
// Agenda of de agenda op de telefoon zelf geregeld opnieuw ophaalt. Zonder aanmelden; de sleutel is het bewijs.
import { scheduleOn } from "@/lib/approval";
import { FEED_DAYS_AHEAD, FEED_DAYS_BACK, feedEvents, isFeedToken } from "@/lib/calendar-feed";
import { addDays, isoDate, parseIsoDate } from "@/lib/holidays";
import { oneOffIcs } from "@/lib/ical";
import { myDay } from "@/lib/my-day";
import { getDailySchoolData } from "@/lib/server/activities";
import { upcomingBookings } from "@/lib/server/bookings";
import { getStagePlan } from "@/lib/server/stages";
import { pruneStagePlan } from "@/lib/stages";
import { getCarePlan } from "@/lib/server/care";
import { getMeetingPlan } from "@/lib/server/meetings";
import { listClassTests } from "@/lib/server/class-tests";
import { pruneMeetingPlan } from "@/lib/meetings";
import { getCouncilPlan } from "@/lib/server/councils";
import { getDutyPlan } from "@/lib/server/duties";
import { getExamPlan } from "@/lib/server/exams";
import { getParentEvening } from "@/lib/server/parent-evening";
import { listSchedules } from "@/lib/server/schools";
import { getMembership } from "@/lib/server/session";
import { listSubstitutionDays } from "@/lib/server/substitutions";
import { findFeedLink } from "@/lib/server/teachers";
import { dayIndexOf, emptyDay } from "@/lib/substitutions";
import { dayOf } from "@/lib/wish-period";

const notFound = () => new Response("Deze agenda bestaat niet (meer).", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  if (!isFeedToken(token)) return notFound();
  const link = await findFeedLink(token);
  if (!link) return notFound();
  const membership = await getMembership(link.organizationId, link.userId, { twoFactor: "overslaan" });
  const stored = await getDailySchoolData(link.organizationId);
  if (!membership || !stored || !stored.data.teachers.some((t) => t.id === link.teacherId)) return notFound();

  const school = stored.data;
  const today = parseIsoDate(dayOf(new Date()))!;
  const from = isoDate(addDays(today, -FEED_DAYS_BACK));
  const until = isoDate(addDays(today, FEED_DAYS_AHEAD));
  const [schedules, history, duties, care, councils, parentEvening, exams, meetings, bookings, tests, stages] = await Promise.all([
    listSchedules(link.organizationId),
    listSubstitutionDays(link.organizationId, from, until),
    getDutyPlan(link.organizationId),
    getCarePlan(link.organizationId),
    getCouncilPlan(link.organizationId),
    getParentEvening(link.organizationId),
    getExamPlan(link.organizationId),
    getMeetingPlan(link.organizationId),
    upcomingBookings(link.organizationId, link.userId, from),
    listClassTests(link.organizationId, from, until),
    getStagePlan(link.organizationId),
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
      day: myDay(school, schedule.placements, link.teacherId, date, {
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
        stages: pruneStagePlan(school, stages),
        pupilsOut: false,
      }),
    });
  }
  const teacher = school.teachers.find((t) => t.id === link.teacherId)!;
  const result = oneOffIcs(`${membership.schoolName}: ${teacher.name}`, feedEvents(school, days, link.teacherId), today);
  if (!result.ok) return notFound();
  // Vraag de agenda om geregeld opnieuw op te halen (Outlook en Apple volgen dit; Google kiest zelf).
  const ics = result.ics.replace("METHOD:PUBLISH\r\n", "METHOD:PUBLISH\r\nREFRESH-INTERVAL;VALUE=DURATION:PT2H\r\nX-PUBLISHED-TTL:PT2H\r\n");
  return new Response(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
