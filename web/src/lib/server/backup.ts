import "server-only";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  activityPlan,
  carePlan,
  stagePlan,
  classDisplay,
  classTest,
  classTestLimit,
  councilPlan,
  dutyPlan,
  examPlan,
  lessonSwap,
  meetingPlan,
  member,
  organization,
  parentEvening,
  roomBooking,
  schedule,
  scheduleComment,
  schoolData,
  schoolLogo,
  schoolPagesHidden,
  schoolSecurity,
  substitutionDay,
  teacherLink,
  user,
  wishRequest,
} from "@/db/schema";
import { BACKUP_FORMAT, BACKUP_VERSION, type Backup } from "@/lib/backup";
import type { RoleName } from "@/lib/permissions";

// Postgres neemt hoogstens 65535 parameters per opdracht: grote lijsten in stukken.
async function insertMany<T>(rows: T[], insert: (part: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += 500) await insert(rows.slice(i, i + 500));
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const at = (s: string | null) => (s ? new Date(s) : null);

/** Alles van één school als back-up (zie lib/backup.ts). Geheime links, meldingen en pushadressen niet. */
export async function buildBackup(organizationId: string): Promise<Backup | null> {
  const where = <T extends { organizationId: unknown }>(table: T) => eq(table.organizationId as never, organizationId);
  const [org] = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, organizationId)).limit(1);
  const [stored] = await db.select().from(schoolData).where(where(schoolData)).limit(1);
  if (!org || !stored) return null;

  const [members, links, schedules, comments, wishes, days, duty, care, stages, meetings, council, evening, exams, activities, display, limits, logo, bookings, swaps, tests, pagesHidden, security] =
    await Promise.all([
      db.select({ userId: member.userId, role: member.role }).from(member).where(where(member)),
      db.select({ userId: teacherLink.userId, teacherId: teacherLink.teacherId }).from(teacherLink).where(where(teacherLink)),
      db.select().from(schedule).where(where(schedule)),
      db.select().from(scheduleComment).where(where(scheduleComment)),
      db.select().from(wishRequest).where(where(wishRequest)),
      db.select().from(substitutionDay).where(where(substitutionDay)),
      db.select().from(dutyPlan).where(where(dutyPlan)),
      db.select().from(carePlan).where(where(carePlan)),
      db.select().from(stagePlan).where(where(stagePlan)),
      db.select().from(meetingPlan).where(where(meetingPlan)),
      db.select().from(councilPlan).where(where(councilPlan)),
      db.select().from(parentEvening).where(where(parentEvening)),
      db.select().from(examPlan).where(where(examPlan)),
      db.select().from(activityPlan).where(where(activityPlan)),
      db.select({ pictos: classDisplay.pictos }).from(classDisplay).where(where(classDisplay)),
      db.select().from(classTestLimit).where(where(classTestLimit)),
      db.select({ mime: schoolLogo.mime, base64: schoolLogo.base64 }).from(schoolLogo).where(where(schoolLogo)),
      db.select().from(roomBooking).where(where(roomBooking)),
      db.select().from(lessonSwap).where(where(lessonSwap)),
      db.select().from(classTest).where(where(classTest)),
      db.select({ hidden: schoolPagesHidden.hidden }).from(schoolPagesHidden).where(where(schoolPagesHidden)),
      db.select({ twoFactor: schoolSecurity.twoFactor }).from(schoolSecurity).where(where(schoolSecurity)),
    ]);

  // Iedereen naar wie iets verwijst (leden, wie een rooster maakte of goedkeurde, wie reserveerde ...).
  const ids = new Set<string>();
  const add = (v: string | null | undefined) => v && ids.add(v);
  members.forEach((m) => add(m.userId));
  schedules.forEach((s) => (add(s.createdBy), add(s.approvedBy)));
  comments.forEach((c) => add(c.userId));
  wishes.forEach((w) => (add(w.userId), add(w.handledBy)));
  bookings.forEach((b) => add(b.userId));
  swaps.forEach((s) => (add(s.fromUserId), add(s.answeredBy)));
  tests.forEach((t) => add(t.createdBy));
  const users = ids.size > 0 ? await db.select({ id: user.id, email: user.email, name: user.name }).from(user).where(inArray(user.id, [...ids])) : [];

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    school: { name: org.name },
    users,
    members: members.map((m) => ({ userId: m.userId, role: m.role as RoleName })),
    teacherLinks: links,
    data: { data: stored.data, version: stored.version, requireApproval: stored.requireApproval, wishFrom: stored.wishFrom, wishUntil: stored.wishUntil },
    schedules: schedules.map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status,
      placements: s.placements,
      pins: s.pins,
      score: s.score ?? null,
      dataVersion: s.dataVersion,
      createdAt: s.createdAt.toISOString(),
      createdBy: s.createdBy,
      approvedAt: iso(s.approvedAt),
      approvedBy: s.approvedBy,
      validFrom: s.validFrom,
    })),
    comments: comments.map((c) => ({ scheduleId: c.scheduleId, userId: c.userId, kind: c.kind, body: c.body, about: c.about ?? null, createdAt: c.createdAt.toISOString() })),
    wishes: wishes.map((w) => ({
      teacherId: w.teacherId,
      userId: w.userId,
      unavailable: w.unavailable,
      wishes: w.wishes,
      note: w.note,
      status: w.status,
      createdAt: w.createdAt.toISOString(),
      handledAt: iso(w.handledAt),
      handledBy: w.handledBy,
    })),
    days: days.map((d) => ({ date: d.date, absences: d.absences, substitutions: d.substitutions, duties: d.duties, covers: d.covers, moves: d.moves })),
    duty: duty[0] ? { posts: duty[0].posts, assignments: duty[0].assignments, covers: duty[0].covers } : null,
    care: care[0] ? { items: care[0].items, slots: care[0].slots, ...(care[0].away?.length ? { away: care[0].away } : {}) } : null,
    stages: stages[0] ? { placements: stages[0].placements, visits: stages[0].visits } : null,
    meetings: meetings[0] ? { meetings: meetings[0].meetings } : null,
    council: council[0]?.plan ?? null,
    parentEvening: evening[0]?.plan ?? null,
    exams: exams[0]?.plan ?? null,
    activities: activities[0]?.plan ?? null,
    pictos: display[0]?.pictos ?? null,
    testLimits: limits[0] ? { perDay: limits[0].perDay, perWeek: limits[0].perWeek, freePeriods: limits[0].freePeriods } : null,
    logo: logo[0] ?? null,
    hiddenPages: pagesHidden[0]?.hidden ?? [],
    twoFactor: security[0]?.twoFactor ?? "geen",
    bookings: bookings.map((b) => ({ date: b.date, roomId: b.roomId, period: b.period, userId: b.userId, note: b.note, createdAt: b.createdAt.toISOString() })),
    swaps: swaps.map((s) => ({
      date: s.date,
      fromTeacherId: s.fromTeacherId,
      fromUserId: s.fromUserId,
      fromLessonId: s.fromLessonId,
      fromPeriod: s.fromPeriod,
      toTeacherId: s.toTeacherId,
      toLessonId: s.toLessonId,
      toPeriod: s.toPeriod,
      status: s.status,
      answeredBy: s.answeredBy,
      answeredAt: iso(s.answeredAt),
      createdAt: s.createdAt.toISOString(),
    })),
    tests: tests.map((t) => ({
      date: t.date,
      period: t.period,
      classIds: t.classIds,
      subject: t.subject,
      kind: t.kind,
      title: t.title,
      teacherId: t.teacherId,
      createdBy: t.createdBy,
      createdAt: t.createdAt.toISOString(),
    })),
  };
}

/**
 * Zet een (nagekeken) back-up in een nieuwe, lege school. Gebruikers worden gekoppeld aan een account met
 * hetzelfde e-mailadres; wie hier geen account heeft, staat in `invite` (de rol om opnieuw uit te nodigen).
 * Wie terugzet, is beheerder (dat regelde het aanmaken van de school al) en wordt niet nog eens lid.
 */
export async function restoreBackupInto(organizationId: string, backup: Backup, restorerId: string): Promise<{ invite: { email: string; role: RoleName }[] }> {
  const emails = backup.users.map((u) => u.email);
  const here = emails.length > 0 ? await db.select({ id: user.id, email: user.email }).from(user).where(inArray(user.email, emails)) : [];
  const byEmail = new Map(here.map((u) => [u.email.toLowerCase(), u.id]));
  const userMap = new Map<string, string>();
  for (const u of backup.users) {
    const found = byEmail.get(u.email);
    if (found) userMap.set(u.id, found);
  }
  const ref = (v: string | null) => (v ? (userMap.get(v) ?? null) : null);
  const invite: { email: string; role: RoleName }[] = [];

  await db.transaction(async (tx) => {
    await tx.insert(schoolData).values({
      organizationId,
      data: backup.data.data,
      version: backup.data.version,
      requireApproval: backup.data.requireApproval,
      wishFrom: backup.data.wishFrom,
      wishUntil: backup.data.wishUntil,
      updatedBy: restorerId,
    });

    const memberRows: (typeof member.$inferInsert)[] = [];
    const linked = new Set<string>([restorerId]);
    for (const m of backup.members) {
      const mapped = userMap.get(m.userId);
      const email = backup.users.find((u) => u.id === m.userId)?.email;
      if (mapped && !linked.has(mapped)) {
        memberRows.push({ id: randomUUID(), organizationId, userId: mapped, role: m.role, createdAt: new Date() });
        linked.add(mapped);
      } else if (!mapped && email) invite.push({ email, role: m.role });
    }
    if (memberRows.length > 0) await tx.insert(member).values(memberRows);
    // Koppelingen aan een naam in het rooster, voor wie lid is (ook wie terugzet). Agenda-abonnementen niet.
    const links = backup.teacherLinks.flatMap((l) => {
      const mapped = userMap.get(l.userId);
      return mapped && linked.has(mapped) ? [{ organizationId, userId: mapped, teacherId: l.teacherId }] : [];
    });
    if (links.length > 0) await tx.insert(teacherLink).values(links);

    const scheduleIds = new Map(backup.schedules.map((s) => [s.id, randomUUID()]));
    if (backup.schedules.length > 0) {
      await insertMany(
        backup.schedules.map((s) => ({
          id: scheduleIds.get(s.id)!,
          organizationId,
          name: s.name,
          status: s.status,
          placements: s.placements,
          pins: s.pins,
          score: s.score,
          dataVersion: s.dataVersion,
          createdAt: new Date(s.createdAt),
          createdBy: ref(s.createdBy),
          approvedAt: at(s.approvedAt),
          approvedBy: ref(s.approvedBy),
          validFrom: s.validFrom,
        })),
        (part) => tx.insert(schedule).values(part),
      );
    }
    if (backup.comments.length > 0) {
      await insertMany(
        backup.comments.map((c) => ({
          id: randomUUID(),
          scheduleId: scheduleIds.get(c.scheduleId)!,
          organizationId,
          userId: ref(c.userId),
          kind: c.kind,
          body: c.body,
          about: c.about,
          createdAt: new Date(c.createdAt),
        })),
        (part) => tx.insert(scheduleComment).values(part),
      );
    }
    if (backup.wishes.length > 0) {
      await insertMany(
        backup.wishes.map((w) => ({
          id: randomUUID(),
          organizationId,
          teacherId: w.teacherId,
          userId: ref(w.userId),
          unavailable: w.unavailable,
          wishes: w.wishes,
          note: w.note,
          status: w.status,
          createdAt: new Date(w.createdAt),
          handledAt: at(w.handledAt),
          handledBy: ref(w.handledBy),
        })),
        (part) => tx.insert(wishRequest).values(part),
      );
    }
    if (backup.days.length > 0) {
      await insertMany(
        backup.days.map((d) => ({
          organizationId,
          date: d.date,
          absences: d.absences,
          substitutions: d.substitutions,
          duties: d.duties ?? [],
          covers: d.covers ?? [],
          moves: d.moves ?? [],
          updatedBy: restorerId,
        })),
        (part) => tx.insert(substitutionDay).values(part),
      );
    }
    if (backup.duty) await tx.insert(dutyPlan).values({ organizationId, posts: backup.duty.posts, assignments: backup.duty.assignments, covers: backup.duty.covers ?? [], updatedBy: restorerId });
    if (backup.stages) await tx.insert(stagePlan).values({ organizationId, placements: backup.stages.placements, visits: backup.stages.visits, updatedBy: restorerId });
    if (backup.care) await tx.insert(carePlan).values({ organizationId, items: backup.care.items, slots: backup.care.slots, away: backup.care.away ?? [], updatedBy: restorerId });
    if (backup.meetings) await tx.insert(meetingPlan).values({ organizationId, meetings: backup.meetings.meetings, updatedBy: restorerId });
    if (backup.council) await tx.insert(councilPlan).values({ organizationId, plan: backup.council, updatedBy: restorerId });
    if (backup.parentEvening) await tx.insert(parentEvening).values({ organizationId, plan: backup.parentEvening, updatedBy: restorerId });
    if (backup.exams) await tx.insert(examPlan).values({ organizationId, plan: backup.exams, updatedBy: restorerId });
    if (backup.activities) await tx.insert(activityPlan).values({ organizationId, plan: backup.activities, updatedBy: restorerId });
    if (backup.pictos) await tx.insert(classDisplay).values({ organizationId, pictos: backup.pictos, updatedBy: restorerId });
    if (backup.testLimits) await tx.insert(classTestLimit).values({ organizationId, ...backup.testLimits });
    if (backup.logo) await tx.insert(schoolLogo).values({ organizationId, mime: backup.logo.mime, base64: backup.logo.base64, updatedBy: restorerId });
    if (backup.hiddenPages.length > 0) await tx.insert(schoolPagesHidden).values({ organizationId, hidden: backup.hiddenPages, updatedBy: restorerId });
    if (backup.twoFactor !== "geen") await tx.insert(schoolSecurity).values({ organizationId, twoFactor: backup.twoFactor, updatedBy: restorerId });
    if (backup.bookings.length > 0) {
      // Een reservatie hoort bij iemand: van wie hier geen account heeft, staat ze op naam van wie terugzet.
      await insertMany(
        backup.bookings.map((b) => ({
          id: randomUUID(),
          organizationId,
          date: b.date,
          roomId: b.roomId,
          period: b.period,
          userId: ref(b.userId) ?? restorerId,
          note: b.note,
          createdAt: new Date(b.createdAt),
        })),
        (part) => tx.insert(roomBooking).values(part),
      );
    }
    if (backup.swaps.length > 0) {
      await insertMany(
        backup.swaps.map((s) => ({
          id: randomUUID(),
          organizationId,
          date: s.date,
          fromTeacherId: s.fromTeacherId,
          fromUserId: ref(s.fromUserId),
          fromLessonId: s.fromLessonId,
          fromPeriod: s.fromPeriod,
          toTeacherId: s.toTeacherId,
          toLessonId: s.toLessonId,
          toPeriod: s.toPeriod,
          status: s.status,
          answeredBy: ref(s.answeredBy),
          answeredAt: at(s.answeredAt),
          createdAt: new Date(s.createdAt),
        })),
        (part) => tx.insert(lessonSwap).values(part),
      );
    }
    if (backup.tests.length > 0) {
      await insertMany(
        backup.tests.map((t) => ({
          id: randomUUID(),
          organizationId,
          date: t.date,
          period: t.period,
          classIds: t.classIds,
          subject: t.subject,
          kind: t.kind,
          title: t.title,
          teacherId: t.teacherId,
          createdBy: ref(t.createdBy),
          createdAt: new Date(t.createdAt),
        })),
        (part) => tx.insert(classTest).values(part),
      );
    }
  });
  return { invite };
}
