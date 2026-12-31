import { cleanAbout, cleanComment, type CommentAbout, type CommentKind, type ScheduleStatus } from "./approval";
import { cleanActivityPlan, type ActivityPlan } from "./activities";
import { MAX_BOOKING_NOTE } from "./bookings";
import { cleanCarePlan, type CarePlan } from "./care";
import { cleanStagePlan, type StagePlan } from "./stages";
import { cleanLimits, cleanTestInput, type ClassTest, type TestLimits } from "./class-tests";
import { cleanCouncilPlan, type CouncilPlan } from "./councils";
import { cleanDutyPlan, type DutyPlan } from "./duties";
import { cleanExamPlan, type ExamPlan } from "./exams";
import { cleanCovers } from "./gap-cover";
import { parseIsoDate } from "./holidays";
import type { SwapStatus } from "./lesson-swaps";
import { parseLogo } from "./logo";
import { cleanHiddenPages } from "./quick-nav";
import { cleanPolicy, type TwoFactorPolicy } from "./two-factor";
import { cleanMeetingPlan, type MeetingPlan } from "./meetings";
import { cleanParentEvening, type ParentEvening } from "./parent-evening";
import { roles, type RoleName } from "./permissions";
import { cleanPictoChoices, subjectsOf, type PictoChoices } from "./pictos";
import { cleanScheduleInput } from "./schedule-clean";
import { parseSchoolData, type SchoolData } from "./school-schema";
import { cleanSubstitutionDay, type SubstitutionDay } from "./substitutions";
import type { Pin, Placement, Score, Slot, Wish } from "./types";

/**
 * Een back-up van één school in één JSON-bestand: alles wat de school zelf invulde en plande, zodat ze
 * terug te zetten is op deze of een andere installatie van Roostr. Geen wachtwoorden, geen meldingen,
 * geen pushadressen en geen geheime links (die maak je na het terugzetten opnieuw).
 * Gebruikers staan erin met naam en e-mailadres: terugzetten koppelt ze aan een account met hetzelfde adres.
 */
export const BACKUP_FORMAT = "roostr-back-up";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export type BackupUser = { id: string; email: string; name: string };

export type BackupSchedule = {
  id: string;
  name: string;
  status: ScheduleStatus;
  placements: Placement[];
  pins: Pin[];
  score: Score | null;
  dataVersion: number;
  createdAt: string;
  createdBy: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  validFrom: string | null;
};

export type BackupComment = { scheduleId: string; userId: string | null; kind: CommentKind; body: string; about: CommentAbout | null; createdAt: string };
export type BackupWish = {
  teacherId: string;
  userId: string | null;
  unavailable: Slot[];
  wishes: Wish[];
  note: string;
  status: "nieuw" | "overgenomen" | "geweigerd";
  createdAt: string;
  handledAt: string | null;
  handledBy: string | null;
};
export type BackupDay = SubstitutionDay & { date: string };
export type BackupBooking = { date: string; roomId: string; period: number; userId: string | null; note: string; createdAt: string };
export type BackupSwap = {
  date: string;
  fromTeacherId: string;
  fromUserId: string | null;
  fromLessonId: string;
  fromPeriod: number;
  toTeacherId: string;
  toLessonId: string;
  toPeriod: number;
  status: SwapStatus;
  answeredBy: string | null;
  answeredAt: string | null;
  createdAt: string;
};
export type BackupTest = Omit<ClassTest, "id"> & { createdBy: string | null; createdAt: string };

export type Backup = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  school: { name: string };
  users: BackupUser[];
  members: { userId: string; role: RoleName }[];
  teacherLinks: { userId: string; teacherId: string }[];
  data: { data: SchoolData; version: number; requireApproval: boolean; wishFrom: string | null; wishUntil: string | null };
  schedules: BackupSchedule[];
  comments: BackupComment[];
  wishes: BackupWish[];
  days: BackupDay[];
  duty: DutyPlan | null;
  care: CarePlan | null;
  // Stages en stagebezoeken (sinds stap 132; een oudere back-up heeft ze niet).
  stages: StagePlan | null;
  meetings: MeetingPlan | null;
  council: CouncilPlan | null;
  parentEvening: ParentEvening | null;
  exams: ExamPlan | null;
  activities: ActivityPlan | null;
  pictos: PictoChoices | null;
  testLimits: TestLimits | null;
  logo: { mime: string; base64: string } | null;
  // De onderdelen die de school uit de bovenbalk haalde (oudere back-ups: leeg).
  hiddenPages: string[];
  // Wie tweestapsverificatie moet aanzetten (oudere back-ups: niet verplicht).
  twoFactor: TwoFactorPolicy;
  bookings: BackupBooking[];
  swaps: BackupSwap[];
  tests: BackupTest[];
};

/** De bestandsnaam van een back-up: roostr-back-up-sint-jozef-2026-12-18.json */
export function backupFileName(schoolName: string, date: string): string {
  const slug =
    schoolName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "school";
  return `roostr-back-up-${slug}-${date}.json`;
}

const LIMIT = { users: 2000, schedules: 500, comments: 5000, wishes: 5000, days: 4000, bookings: 20000, swaps: 5000, tests: 20000 };

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);
const id = (v: unknown): string | null => (typeof v === "string" && v.length > 0 && v.length <= 100 ? v : null);
const optId = (v: unknown): string | null => id(v);
const time = (v: unknown): string | null => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : null);
const day = (v: unknown): string | null => (typeof v === "string" && parseIsoDate(v) ? v : null);
const int = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);
const list = (v: unknown, max: number): unknown[] | null => (Array.isArray(v) && v.length <= max ? v : null);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const scheduleStatuses: ScheduleStatus[] = ["concept", "ter_goedkeuring", "goedgekeurd", "afgekeurd", "gepubliceerd", "gepland"];
const commentKinds: CommentKind[] = ["opmerking", "gevraagd", "ingetrokken", "goedgekeurd", "afgekeurd", "gepubliceerd", "gepland", "niet_gepland"];
const swapStatuses: SwapStatus[] = ["gevraagd", "aanvaard", "geweigerd", "ingetrokken", "vervallen", "ongedaan"];

export type ReadBackup = { ok: true; backup: Backup; dropped: string[] } | { ok: false; error: string };

/**
 * Leest een back-up en kijkt elk onderdeel na zoals Roostr dat ook doet bij het bewaren. Een onderdeel dat
 * niet klopt, valt weg (en staat in `dropped`); zonder geldige roostergegevens lukt het terugzetten niet.
 */
export function readBackup(text: string): ReadBackup {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: "Dit bestand is te groot voor een back-up van Roostr." };
  let raw: Record<string, unknown>;
  try {
    raw = rec(JSON.parse(text));
  } catch {
    return { ok: false, error: "Dit is geen back-up van Roostr (geen geldig JSON-bestand)." };
  }
  if (raw.format !== BACKUP_FORMAT) return { ok: false, error: "Dit is geen back-up van Roostr." };
  if (raw.version !== BACKUP_VERSION) return { ok: false, error: "Deze back-up komt van een andere versie van Roostr en kan hier niet teruggezet worden." };

  const rawData = rec(raw.data);
  const parsed = parseSchoolData(rawData.data);
  if (!parsed.ok) return { ok: false, error: `De roostergegevens in de back-up kloppen niet: ${parsed.error}` };
  const data = parsed.data;
  const school = { name: str(rec(raw.school).name, 80)?.trim() || "School", ...data };
  const dropped: string[] = [];
  const drop = (what: string) => dropped.push(what);

  // Gebruikers en leden: alleen met een geldig e-mailadres en een rol die bestaat.
  const users: BackupUser[] = [];
  for (const u of list(raw.users, LIMIT.users) ?? []) {
    const r = rec(u);
    const userId = id(r.id);
    const email = str(r.email, 200)?.trim().toLowerCase();
    if (userId && email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) users.push({ id: userId, email, name: str(r.name, 120) ?? "" });
  }
  const known = new Set(users.map((u) => u.id));
  const userRef = (v: unknown): string | null => {
    const ref = optId(v);
    return ref && known.has(ref) ? ref : null;
  };
  const members: Backup["members"] = [];
  for (const m of list(raw.members, LIMIT.users) ?? []) {
    const r = rec(m);
    const userId = userRef(r.userId);
    if (userId && typeof r.role === "string" && r.role in roles && !members.some((x) => x.userId === userId)) members.push({ userId, role: r.role as RoleName });
  }
  const teacherIds = new Set(data.teachers.map((t) => t.id));
  const teacherLinks: Backup["teacherLinks"] = [];
  for (const l of list(raw.teacherLinks, LIMIT.users) ?? []) {
    const r = rec(l);
    const userId = userRef(r.userId);
    const teacherId = id(r.teacherId);
    if (userId && teacherId && teacherIds.has(teacherId) && !teacherLinks.some((x) => x.userId === userId || x.teacherId === teacherId)) {
      teacherLinks.push({ userId, teacherId });
    }
  }

  const schedules: BackupSchedule[] = [];
  let badSchedules = 0;
  for (const s of list(raw.schedules, LIMIT.schedules) ?? []) {
    const r = rec(s);
    const sid = id(r.id);
    const clean = cleanScheduleInput({ placements: r.placements, pins: r.pins, score: r.score });
    const status = scheduleStatuses.find((x) => x === r.status);
    if (!sid || !clean.ok || !status || schedules.some((x) => x.id === sid)) {
      badSchedules++;
      continue;
    }
    schedules.push({
      id: sid,
      name: str(r.name, 80)?.trim() || "Naamloze versie",
      status,
      ...clean.value,
      dataVersion: int(r.dataVersion, 0, 1_000_000_000) ?? 1,
      createdAt: time(r.createdAt) ?? new Date().toISOString(),
      createdBy: userRef(r.createdBy),
      approvedAt: time(r.approvedAt),
      approvedBy: userRef(r.approvedBy),
      validFrom: day(r.validFrom),
    });
  }
  if (badSchedules > 0) drop(badSchedules === 1 ? "1 roosterversie die niet klopte" : `${badSchedules} roosterversies die niet klopten`);
  // Hoogstens één gepubliceerde versie.
  let published = false;
  for (const s of schedules) {
    if (s.status !== "gepubliceerd") continue;
    if (published) s.status = "concept";
    published = true;
  }
  const scheduleIds = new Set(schedules.map((s) => s.id));

  const comments: BackupComment[] = [];
  for (const c of list(raw.comments, LIMIT.comments) ?? []) {
    const r = rec(c);
    const scheduleId = id(r.scheduleId);
    const kind = commentKinds.find((k) => k === r.kind);
    if (!scheduleId || !scheduleIds.has(scheduleId) || !kind) continue;
    const body = r.body === "" ? "" : cleanComment(r.body);
    if (body === null) continue;
    comments.push({ scheduleId, userId: userRef(r.userId), kind, body, about: cleanAbout(r.about), createdAt: time(r.createdAt) ?? new Date().toISOString() });
  }

  const slotOk = (v: unknown): v is Slot => {
    const r = rec(v);
    return int(r.day, 0, data.grid.days.length - 1) !== null && int(r.period, 0, data.grid.periods.length - 1) !== null;
  };
  const wishes: BackupWish[] = [];
  for (const w of list(raw.wishes, LIMIT.wishes) ?? []) {
    const r = rec(w);
    const teacherId = id(r.teacherId);
    const unavailable = list(r.unavailable, 112);
    const wishList = list(r.wishes, 112);
    const status = r.status === "overgenomen" || r.status === "geweigerd" ? r.status : r.status === "nieuw" ? "nieuw" : null;
    if (!teacherId || !teacherIds.has(teacherId) || !unavailable || !wishList || !status) continue;
    if (!unavailable.every(slotOk)) continue;
    if (!wishList.every((x) => slotOk(rec(x).slot) && int(rec(x).weight, 1, 10) !== null)) continue;
    wishes.push({
      teacherId,
      userId: userRef(r.userId),
      unavailable: unavailable.map((s) => ({ day: (s as Slot).day, period: (s as Slot).period })),
      wishes: wishList.map((x) => {
        const wr = rec(x);
        const slot = wr.slot as Slot;
        return { slot: { day: slot.day, period: slot.period }, weight: wr.weight as number };
      }),
      note: str(r.note, 500) ?? "",
      status,
      createdAt: time(r.createdAt) ?? new Date().toISOString(),
      handledAt: time(r.handledAt),
      handledBy: userRef(r.handledBy),
    });
  }

  const days: BackupDay[] = [];
  let badDays = 0;
  for (const d of list(raw.days, LIMIT.days) ?? []) {
    const r = rec(d);
    const date = day(r.date);
    const clean = date ? cleanSubstitutionDay(school, r) : null;
    if (!date || !clean || !clean.ok || days.some((x) => x.date === date)) {
      badDays++;
      continue;
    }
    days.push({ date, ...clean.value });
  }
  if (badDays > 0) drop(badDays === 1 ? "1 dag met vervangingen die niet klopte" : `${badDays} dagen met vervangingen die niet klopten`);

  // De plannen van één rij per school.
  const plan = <T>(value: unknown, label: string, clean: (v: unknown) => { ok: true; value: T } | { ok: false; error: string }): T | null => {
    if (value === null || value === undefined) return null;
    const result = clean(value);
    if (!result.ok) {
      drop(label);
      return null;
    }
    return result.value;
  };
  let duty = plan(raw.duty, "de toezichten", (v) => cleanDutyPlan(data, v));
  if (duty) {
    const covers = cleanCovers(data, rec(raw.duty).covers ?? []);
    if ("error" in covers) drop("de opvang bij springuren");
    else if (covers.length > 0) duty = { ...duty, covers };
  }
  const care = plan(raw.care, "de begeleiding van leerlingen", (v) => cleanCarePlan(data, v));
  const stages = plan(raw.stages, "de stages", (v) => cleanStagePlan(data, v));
  const meetings = plan(raw.meetings, "het overleg", (v) => cleanMeetingPlan(data, v));
  const council = plan(raw.council, "de klassenraden", (v) => cleanCouncilPlan(data, v));
  const parentEvening = plan(raw.parentEvening, "het oudercontact", (v) => cleanParentEvening(data, v));
  const exams = plan(raw.exams, "de examens", (v) => cleanExamPlan(data, v));
  const activities = plan(raw.activities, "de uitstappen en activiteiten", (v) => cleanActivityPlan(data, v));
  const pictos = plan(raw.pictos, "de pictogrammen", (v) => cleanPictoChoices(subjectsOf(data), v));
  const testLimits = plan(raw.testLimits, "de grenzen voor toetsen", (v) => cleanLimits(v));

  let logo: Backup["logo"] = null;
  if (raw.logo !== null && raw.logo !== undefined) {
    const r = rec(raw.logo);
    const mime = str(r.mime, 40);
    const base64 = str(r.base64, 400_000);
    const parsedLogo = mime && base64 ? parseLogo(`data:${mime};base64,${base64}`) : null;
    if (parsedLogo && parsedLogo.ok) logo = { mime: parsedLogo.value.mime, base64: parsedLogo.value.base64 };
    else drop("het logo");
  }

  const hiddenPages = cleanHiddenPages(raw.hiddenPages);
  const twoFactor = cleanPolicy(raw.twoFactor);

  const roomIds = new Set(data.rooms.map((r) => r.id));
  const bookings: BackupBooking[] = [];
  for (const b of list(raw.bookings, LIMIT.bookings) ?? []) {
    const r = rec(b);
    const date = day(r.date);
    const roomId = id(r.roomId);
    const period = int(r.period, 0, data.grid.periods.length - 1);
    if (!date || !roomId || !roomIds.has(roomId) || period === null) continue;
    if (bookings.some((x) => x.date === date && x.roomId === roomId && x.period === period)) continue;
    bookings.push({ date, roomId, period, userId: userRef(r.userId), note: (str(r.note, MAX_BOOKING_NOTE) ?? "").trim(), createdAt: time(r.createdAt) ?? new Date().toISOString() });
  }

  const lessonIds = new Set(data.lessons.map((l) => l.id));
  const swaps: BackupSwap[] = [];
  for (const s of list(raw.swaps, LIMIT.swaps) ?? []) {
    const r = rec(s);
    const date = day(r.date);
    const status = swapStatuses.find((x) => x === r.status);
    const fromTeacherId = id(r.fromTeacherId);
    const toTeacherId = id(r.toTeacherId);
    const fromLessonId = id(r.fromLessonId);
    const toLessonId = id(r.toLessonId);
    const fromPeriod = int(r.fromPeriod, 0, data.grid.periods.length - 1);
    const toPeriod = int(r.toPeriod, 0, data.grid.periods.length - 1);
    if (!date || !status || !fromTeacherId || !toTeacherId || !fromLessonId || !toLessonId || fromPeriod === null || toPeriod === null) continue;
    if (!teacherIds.has(fromTeacherId) || !teacherIds.has(toTeacherId) || !lessonIds.has(fromLessonId) || !lessonIds.has(toLessonId)) continue;
    swaps.push({
      date,
      fromTeacherId,
      fromUserId: userRef(r.fromUserId),
      fromLessonId,
      fromPeriod,
      toTeacherId,
      toLessonId,
      toPeriod,
      status,
      answeredBy: userRef(r.answeredBy),
      answeredAt: time(r.answeredAt),
      createdAt: time(r.createdAt) ?? new Date().toISOString(),
    });
  }

  const tests: BackupTest[] = [];
  for (const t of list(raw.tests, LIMIT.tests) ?? []) {
    const r = rec(t);
    const clean = cleanTestInput(data, r);
    if (!clean.ok) continue;
    tests.push({ ...clean.value, createdBy: userRef(r.createdBy), createdAt: time(r.createdAt) ?? new Date().toISOString() });
  }

  const backup: Backup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: time(raw.createdAt) ?? new Date().toISOString(),
    school: { name: school.name },
    users,
    members,
    teacherLinks,
    data: {
      data,
      version: int(rawData.version, 1, 1_000_000_000) ?? 1,
      requireApproval: rawData.requireApproval === true,
      wishFrom: day(rawData.wishFrom),
      wishUntil: day(rawData.wishUntil),
    },
    schedules,
    comments,
    wishes,
    days,
    duty,
    care,
    stages,
    meetings,
    council,
    parentEvening,
    exams,
    activities,
    pictos,
    testLimits,
    logo,
    hiddenPages,
    twoFactor,
    bookings,
    swaps,
    tests,
  };
  return { ok: true, backup, dropped };
}

/** In gewone taal wat er in een back-up zit, bv. "4 klassen, 12 leerkrachten, 3 roosterversies en 20 dagen vervangingen". */
export function backupSummary(b: Backup): string {
  const n = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`;
  const parts = [
    n(b.data.data.classes.length, "klas", "klassen"),
    n(b.data.data.teachers.length, "leerkracht", "leerkrachten"),
    n(b.schedules.length, "roosterversie", "roosterversies"),
  ];
  if (b.days.length > 0) parts.push(n(b.days.length, "dag met vervangingen", "dagen met vervangingen"));
  if (b.members.length > 0) parts.push(n(b.members.length, "lid van het team", "leden van het team"));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} en ${parts.at(-1)}` : parts[0];
}

/** Na hoeveel dagen Roostr een beheerder aan een back-up herinnert (ROOSTR_BACKUP_REMINDER_DAYS), of null: nooit. */
export function reminderDays(raw: string | undefined): number | null {
  const days = Number(raw);
  return Number.isInteger(days) && days >= 1 && days <= 365 ? days : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Moet de beheerder aan een back-up herinnerd worden? Nog nooit of langer dan `days` dagen geleden. */
export function backupDue(backupAt: Date | null, now: Date, days: number | null): boolean {
  if (days === null) return false;
  return !backupAt || now.getTime() - backupAt.getTime() >= days * DAY_MS;
}

/** "Nog geen back-up gedownload." of "Laatste back-up: vandaag om 14.05." / "… 3 dagen geleden (15 december)." */
export function backupAgeText(backupAt: Date | null, now: Date): string {
  if (!backupAt) return "Nog geen back-up gedownload.";
  const zone = "Europe/Brussels";
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(backupAt))) / DAY_MS);
  const clock = new Intl.DateTimeFormat("nl-BE", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(backupAt).replace(":", ".");
  const date = new Intl.DateTimeFormat("nl-BE", { timeZone: zone, day: "numeric", month: "long" }).format(backupAt);
  if (days <= 0) return `Laatste back-up: vandaag om ${clock}.`;
  if (days === 1) return `Laatste back-up: gisteren om ${clock}.`;
  return `Laatste back-up: ${days} dagen geleden (${date}).`;
}
