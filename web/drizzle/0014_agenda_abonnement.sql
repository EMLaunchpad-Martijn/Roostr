ALTER TABLE "teacher_link" ADD COLUMN "calendar_token" text;--> statement-breakpoint
CREATE UNIQUE INDEX "teacher_link_calendar_token_idx" ON "teacher_link" USING btree ("calendar_token");