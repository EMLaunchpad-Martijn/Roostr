import { relations } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { organization, user } from "./auth-schema";
import type { Pin, Placement, Score, School } from "@/lib/types";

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
