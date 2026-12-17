CREATE TABLE "schedule_comment" (
	"id" text PRIMARY KEY NOT NULL,
	"schedule_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text,
	"kind" text DEFAULT 'opmerking' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"about" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "schedule" ADD COLUMN "approved_at" timestamp;--> statement-breakpoint
ALTER TABLE "schedule" ADD COLUMN "approved_by" text;--> statement-breakpoint
ALTER TABLE "school_data" ADD COLUMN "require_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_comment" ADD CONSTRAINT "schedule_comment_schedule_id_schedule_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedule"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_comment" ADD CONSTRAINT "schedule_comment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_comment" ADD CONSTRAINT "schedule_comment_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedule_comment_schedule_idx" ON "schedule_comment" USING btree ("schedule_id");--> statement-breakpoint
ALTER TABLE "schedule" ADD CONSTRAINT "schedule_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;