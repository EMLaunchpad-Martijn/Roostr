import { relations } from "drizzle-orm";
import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { organization, user } from "./auth-schema";
import type { CommentAbout, CommentKind, ScheduleStatus } from "@/lib/approval";
import type { CareItem, CareSlot, StudentAway } from "@/lib/care";
import type { StagePlacement, StageVisit } from "@/lib/stages";
import type { Meeting } from "@/lib/meetings";
import type { CouncilPlan } from "@/lib/councils";
import type { DutyAssignment, DutyPost } from "@/lib/duties";
import type { GapCover } from "@/lib/gap-cover";
import type { ParentEvening } from "@/lib/parent-evening";
import type { ExamPlan } from "@/lib/exams";
import type { ActivityPlan } from "@/lib/activities";
import type { PictoChoices } from "@/lib/pictos";
import type { Absence, CoverSubstitution, DutySubstitution, LessonMove, Substitution } from "@/lib/substitutions";
import type { SwapStatus } from "@/lib/lesson-swaps";
import type { ClassTestKind, TestFreePeriod } from "@/lib/class-tests";
import type { Pin, Placement, Score, School, Slot, Wish } from "@/lib/types";

// Tabellen van Better Auth (gebruikers, sessies, scholen = "organization", leden, uitnodigingen).
export * from "./auth-schema";

/**
 * De roostergegevens van een school (dagindeling, leerkrachten, klassen, lokalen,
 * lesopdrachten) als één document. `version` stijgt bij elke wijziging, zodat twee
 * collega's elkaars werk niet ongemerkt overschrijven.
 */
export const schoolData = pgTable("school_data", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<Omit<School, "name">>().notNull(),
  version: integer("version").notNull().default(1),
  // Moet de directie een rooster goedkeuren voor het gepubliceerd kan worden?
  requireApproval: boolean("require_approval").notNull().default(false),
  // De periode waarin leerkrachten zelf wensen kunnen doorgeven (eerste en laatste dag). Leeg: altijd.
  wishFrom: date("wish_from", { mode: "string" }),
  wishUntil: date("wish_until", { mode: "string" }),
  // Geheime link voor een scherm in de leraarskamer met de vervangingen van vandaag. Leeg: uit.
  screenToken: text("screen_token").unique(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  // Wanneer een beheerder het laatst een back-up downloadde (zie lib/backup.ts), of null: nog nooit.
  backupAt: timestamp("backup_at"),
});

export type { ScheduleStatus } from "@/lib/approval";

/** Een opgeslagen roosterversie (scenario) van een school. */
export const schedule = pgTable(
  "schedule",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    status: text("status").$type<ScheduleStatus>().notNull().default("concept"),
    placements: jsonb("placements").$type<Placement[]>().notNull(),
    pins: jsonb("pins").$type<Pin[]>().notNull().default([]),
    score: jsonb("score").$type<Score | null>(),
    // Met welke versie van de gegevens dit rooster berekend is.
    dataVersion: integer("data_version").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    // Wie deze versie goedkeurde en wanneer; blijft staan als de versie later vervangen wordt.
    approvedAt: timestamp("approved_at"),
    approvedBy: text("approved_by").references(() => user.id, { onDelete: "set null" }),
    // Voor een geplande versie (status gepland): de eerste dag waarop dit rooster geldt (JJJJ-MM-DD).
    validFrom: text("valid_from"),
  },
  (t) => [index("schedule_organization_idx").on(t.organizationId)],
);

/**
 * Het verloop van een roosterversie: opmerkingen van roostermaker en directie,
 * en elke stap van de goedkeuring (gevraagd, goedgekeurd, afgekeurd, gepubliceerd).
 */
export const scheduleComment = pgTable(
  "schedule_comment",
  {
    id: text("id").primaryKey(),
    scheduleId: text("schedule_id")
      .notNull()
      .references(() => schedule.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    kind: text("kind").$type<CommentKind>().notNull().default("opmerking"),
    body: text("body").notNull().default(""),
    // Het weekrooster waarover de opmerking gaat (een klas, leerkracht of lokaal), of niets.
    about: jsonb("about").$type<CommentAbout | null>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("schedule_comment_schedule_idx").on(t.scheduleId)],
);

export const scheduleRelations = relations(schedule, ({ one }) => ({
  creator: one(user, { fields: [schedule.createdBy], references: [user.id] }),
}));

/**
 * Koppelt een lid van de school aan een leerkracht uit de roostergegevens. Zo ziet
 * die leerkracht "Mijn rooster" en kan hij of zij zelf wensen doorgeven.
 */
export const teacherLink = pgTable(
  "teacher_link",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // Het id van de leerkracht in school_data.data.teachers.
    teacherId: text("teacher_id").notNull(),
    // De geheime sleutel van het agenda-abonnement (zie lib/calendar-feed.ts), of null als het uit staat.
    calendarToken: text("calendar_token"),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userId] }),
    uniqueIndex("teacher_link_teacher_idx").on(t.organizationId, t.teacherId),
    uniqueIndex("teacher_link_calendar_token_idx").on(t.calendarToken),
  ],
);

export type WishRequestStatus = "nieuw" | "overgenomen" | "geweigerd";

/**
 * Wat een leerkracht zelf doorgeeft over wanneer hij of zij niet kan of liever
 * geen les heeft. De roostermaker beslist of het in de gegevens komt.
 */
export const wishRequest = pgTable(
  "wish_request",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    teacherId: text("teacher_id").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    unavailable: jsonb("unavailable").$type<Slot[]>().notNull(),
    wishes: jsonb("wishes").$type<Wish[]>().notNull(),
    note: text("note").notNull().default(""),
    status: text("status").$type<WishRequestStatus>().notNull().default("nieuw"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    handledAt: timestamp("handled_at"),
    handledBy: text("handled_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [index("wish_request_organization_idx").on(t.organizationId)],
);

/**
 * Een geheime link waarmee één leerkracht zonder account wensen doorgeeft (bv. voor wie nog geen
 * account heeft). Eén link per leerkracht; een nieuwe link vervangt de oude.
 */
export const wishLink = pgTable(
  "wish_link",
  {
    token: text("token").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    teacherId: text("teacher_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("wish_link_teacher_idx").on(t.organizationId, t.teacherId)],
);

/**
 * Een leerkracht zonder account vraagt via de wenslink een account aan. De roostermaker nodigt uit (dan staat
 * de uitnodiging erbij) of weigert. Bij het aanvaarden van de uitnodiging wordt het account aan die leerkracht
 * gekoppeld en verdwijnt de aanvraag.
 */
export const accountRequest = pgTable(
  "account_request",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    teacherId: text("teacher_id").notNull(),
    email: text("email").notNull(),
    // nieuw, uitgenodigd of geweigerd
    status: text("status").notNull().default("nieuw"),
    invitationId: text("invitation_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("account_request_teacher_idx").on(t.organizationId, t.teacherId)],
);

/**
 * De vervangingen van één schooldag: welke leerkrachten afwezig zijn en wat er met hun lessen
 * gebeurt (een vervanger, opvang of de les valt weg). Eén rij per school en dag.
 */
export const substitutionDay = pgTable(
  "substitution_day",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    absences: jsonb("absences").$type<Absence[]>().notNull().default([]),
    substitutions: jsonb("substitutions").$type<Substitution[]>().notNull().default([]),
    // Wie de toezichten van de afwezigen overneemt.
    duties: jsonb("duties").$type<DutySubstitution[]>().notNull().default([]),
    // Wie de opvang van een klas op een springuur overneemt van een afwezige.
    covers: jsonb("covers").$type<CoverSubstitution[]>().notNull().default([]),
    // Lessen die alleen op deze dag op een ander lesuur staan (bv. zodat een klas vroeger naar huis kan).
    moves: jsonb("moves").$type<LessonMove[]>().notNull().default([]),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.date] })],
);

/**
 * Het toezichtrooster van een school: de plaatsen waar toezicht nodig is (speelplaats, refter,
 * poort) en wie er op welke pauze staat. Eén rij per school, los van de roostergegevens, zodat
 * het bewaren van toezichten niet botst met iemand die tegelijk de gegevens bewerkt.
 */
export const dutyPlan = pgTable("duty_plan", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  posts: jsonb("posts").$type<DutyPost[]>().notNull().default([]),
  assignments: jsonb("assignments").$type<DutyAssignment[]>().notNull().default([]),
  // Opvang bij springuren van klassen (gap-cover.ts).
  covers: jsonb("covers").$type<GapCover[]>().notNull().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// Begeleiding van leerlingen (kine, logo, zorg): één rij per school. Leerlingen alleen met initialen of een code.
export const carePlan = pgTable("care_plan", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  items: jsonb("items").$type<CareItem[]>().notNull().default([]),
  slots: jsonb("slots").$type<CareSlot[]>().notNull().default([]),
  // Leerlingen die op vaste lesuren niet op school zijn (alleen initialen en lesuren).
  away: jsonb("away").$type<StudentAway[]>().notNull().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// Stages en stagebezoeken: één rij per school. Leerlingen alleen met initialen of een code.
export const stagePlan = pgTable("stage_plan", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  placements: jsonb("placements").$type<StagePlacement[]>().notNull().default([]),
  visits: jsonb("visits").$type<StageVisit[]>().notNull().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// Overleg (MDO, klasteam, vakgroep): vaste lesuren waarop een groep collega's samen vrij is. Eén rij per school.
export const meetingPlan = pgTable("meeting_plan", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  meetings: jsonb("meetings").$type<Meeting[]>().notNull().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// Het logo van een school (PNG of JPEG, al verkleind in de browser), voor afdrukken en schermen. Eén rij per school.
/** Welke onderdelen een school niet in de bovenbalk wil (bv. Stages in een school zonder stages). Leeg = alles. */
/** Beveiliging per school: wie tweestapsverificatie moet aanzetten ("beheer" = iedereen behalve leerkrachten, of "iedereen"). Geen rij: niet verplicht. */
export const schoolSecurity = pgTable("school_security", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  twoFactor: text("two_factor").$type<"beheer" | "iedereen">().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

export const schoolPagesHidden = pgTable("school_pages_hidden", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  hidden: jsonb("hidden").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

export const schoolLogo = pgTable("school_logo", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  base64: text("base64").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// Een lokaal gereserveerd voor één lesuur op één dag. Een lokaal kan per lesuur maar één keer gereserveerd zijn.
export const roomBooking = pgTable(
  "room_booking",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    roomId: text("room_id").notNull(),
    period: integer("period").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("room_booking_slot").on(t.organizationId, t.date, t.roomId, t.period), index("room_booking_user").on(t.organizationId, t.userId)],
);

// Klassenraden: welke klas wanneer, op de momenten die de school koos. Eén plan per school.
export const councilPlan = pgTable("council_plan", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  plan: jsonb("plan").$type<CouncilPlan>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// Oudercontact: de gezinnen met de leerkrachten die ze willen spreken, en de gesprekken. Eén per school.
export const parentEvening = pgTable("parent_evening", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  plan: jsonb("plan").$type<ParentEvening>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// Examenrooster: de momenten, de examens en welk examen wanneer. Eén per school.
export const examPlan = pgTable("exam_plan", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  plan: jsonb("plan").$type<ExamPlan>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

export const activityPlan = pgTable("activity_plan", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  plan: jsonb("plan").$type<ActivityPlan>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

// De dagplanning per klas: de pictogrammen die de school per vak koos, en de geheime link voor het
// digibord in de klas (zonder aanmelden).
export const classDisplay = pgTable(
  "class_display",
  {
    organizationId: text("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    pictos: jsonb("pictos").$type<PictoChoices>().notNull().default({}),
    screenToken: text("screen_token"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("class_display_screen_token_idx").on(t.screenToken)],
);

// Het weekrooster per klas voor ouders en leerlingen, achter een geheime link (zonder aanmelden). Eén rij per school.
export const publicTimetable = pgTable(
  "public_timetable",
  {
    organizationId: text("organization_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    showTeachers: boolean("show_teachers").notNull().default(true),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("public_timetable_token_idx").on(t.token)],
);

// Meldingen in Roostr zelf (ook als de school geen mailserver heeft): een nieuwe vervanging, een beslissing over
// wensen, een nieuw rooster, een afwezigheid die een collega zelf meldde, een vraag om goedkeuring.
export const notification = pgTable(
  "notification",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    text: text("text").notNull(),
    href: text("href").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    readAt: timestamp("read_at"),
  },
  (t) => [index("notification_user_idx").on(t.organizationId, t.userId, t.createdAt)],
);

// Vorige versies van de schoolgegevens: bij elke keer bewaren komt de versie die er stond hierin,
// zodat de school een vergissing kan terugdraaien. Roostr houdt de laatste versies (zie data-history).
export const schoolDataHistory = pgTable(
  "school_data_history",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    data: jsonb("data").$type<Omit<School, "name">>().notNull(),
    // Wanneer en door wie deze versie gemaakt werd.
    updatedAt: timestamp("updated_at").notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    archivedAt: timestamp("archived_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.version] })],
);

// Wie nu aan de gegevens van een school werkt (niet-bewaarde wijzigingen): de werkruimte meldt dat
// elke 20 seconden, zodat collega's zien dat iemand anders ook bezig is. Oud = niet meer bezig.
export const dataPresence = pgTable(
  "data_presence",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    seenAt: timestamp("seen_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] })],
);

/**
 * Een toestel (browser) dat meldingen als pushbericht wil krijgen. Per gebruiker, niet per school: de
 * melding zegt zelf over welke school het gaat. `endpoint` is het adres bij de pushdienst van de browser.
 */
export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("push_subscription_endpoint_idx").on(t.endpoint), index("push_subscription_user_idx").on(t.userId)],
);

/** Instellingen van de hele installatie, zoals de sleutels voor pushberichten (VAPID). */
export const appSetting = pgTable("app_setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * De rondleiding na het aanmaken van een account: wanneer iemand ze afrondde of oversloeg. Zonder rij krijgt
 * die persoon de rondleiding te zien. Accounts van voor de rondleiding kregen bij de migratie een rij.
 */
export const userTutorial = pgTable("user_tutorial", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  skipped: boolean("skipped").notNull().default(false),
  doneAt: timestamp("done_at").defaultNow().notNull(),
});

/**
 * Welke meldingen iemand als pushbericht wil, per school. Zonder rij: alles. `pushOff` zijn de soorten
 * zonder pushbericht (de melding zelf blijft in Roostr staan); `quiet` = geen pushberichten 's avonds en 's nachts.
 */
export const notificationPreference = pgTable(
  "notification_preference",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    pushOff: jsonb("push_off").$type<string[]>().notNull().default([]),
    quiet: boolean("quiet").notNull().default(false),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] })],
);

/**
 * Een vraag om een lesuur te ruilen: leerkracht A vraagt aan B om op één dag twee lessen van dezelfde
 * klas van uur te wisselen. Aanvaardt B, dan komen de twee verschuivingen bij die dag (substitution_day.moves).
 * status: gevraagd, aanvaard, geweigerd, ingetrokken, vervallen (kon niet meer), ongedaan (na aanvaarden teruggezet).
 */
export const lessonSwap = pgTable(
  "lesson_swap",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    fromTeacherId: text("from_teacher_id").notNull(),
    fromUserId: text("from_user_id").references(() => user.id, { onDelete: "set null" }),
    fromLessonId: text("from_lesson_id").notNull(),
    fromPeriod: integer("from_period").notNull(),
    toTeacherId: text("to_teacher_id").notNull(),
    toLessonId: text("to_lesson_id").notNull(),
    toPeriod: integer("to_period").notNull(),
    status: text("status").$type<SwapStatus>().notNull().default("gevraagd"),
    answeredBy: text("answered_by").references(() => user.id, { onDelete: "set null" }),
    answeredAt: timestamp("answered_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("lesson_swap_org_date").on(t.organizationId, t.date)],
);

/**
 * Toetsen en taken per klas (de toetsenkalender): wie wat wanneer plant, zodat een klas niet te veel
 * toetsen op één dag of in één week krijgt. Geen gegevens van leerlingen.
 */
export const classTest = pgTable(
  "class_test",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    // Het lesuur (vanaf 0), of null als het niet vastligt.
    period: integer("period"),
    classIds: jsonb("class_ids").$type<string[]>().notNull(),
    subject: text("subject").notNull(),
    kind: text("kind").$type<ClassTestKind>().notNull(),
    title: text("title").notNull().default(""),
    teacherId: text("teacher_id"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("class_test_org_date").on(t.organizationId, t.date)],
);

/** Hoeveel toetsen een klas hoogstens krijgt (null: geen grens). Ontbreekt de rij, dan geldt de standaard. */
export const classTestLimit = pgTable("class_test_limit", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  perDay: integer("per_day"),
  perWeek: integer("per_week"),
  // Toetsvrije periodes (bv. de week voor de examens): daar plant een leerkracht geen toetsen.
  freePeriods: jsonb("free_periods").$type<TestFreePeriod[]>().default([]).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
