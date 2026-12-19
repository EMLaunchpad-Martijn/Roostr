CREATE TABLE "public_timetable" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"show_teachers" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "public_timetable" ADD CONSTRAINT "public_timetable_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_timetable" ADD CONSTRAINT "public_timetable_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "public_timetable_token_idx" ON "public_timetable" USING btree ("token");