import { relations } from "drizzle-orm";
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { organization, user } from "./auth-schema";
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
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
});

export type ScheduleStatus = "concept" | "gepubliceerd";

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
  },
  (t) => [index("schedule_organization_idx").on(t.organizationId)],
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
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userId] }),
    uniqueIndex("teacher_link_teacher_idx").on(t.organizationId, t.teacherId),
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
