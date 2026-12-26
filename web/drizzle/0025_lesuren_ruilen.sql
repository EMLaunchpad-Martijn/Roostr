CREATE TABLE "lesson_swap" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"date" date NOT NULL,
	"from_teacher_id" text NOT NULL,
	"from_user_id" text,
	"from_lesson_id" text NOT NULL,
	"from_period" integer NOT NULL,
	"to_teacher_id" text NOT NULL,
	"to_lesson_id" text NOT NULL,
	"to_period" integer NOT NULL,
	"status" text DEFAULT 'gevraagd' NOT NULL,
	"answered_by" text,
	"answered_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lesson_swap" ADD CONSTRAINT "lesson_swap_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_swap" ADD CONSTRAINT "lesson_swap_from_user_id_user_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_swap" ADD CONSTRAINT "lesson_swap_answered_by_user_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_swap_org_date" ON "lesson_swap" USING btree ("organization_id","date");