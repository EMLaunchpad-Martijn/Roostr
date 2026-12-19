CREATE TABLE "teacher_link" (
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"teacher_id" text NOT NULL,
	CONSTRAINT "teacher_link_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "wish_request" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"teacher_id" text NOT NULL,
	"user_id" text,
	"unavailable" jsonb NOT NULL,
	"wishes" jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'nieuw' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"handled_at" timestamp,
	"handled_by" text
);
--> statement-breakpoint
ALTER TABLE "teacher_link" ADD CONSTRAINT "teacher_link_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_link" ADD CONSTRAINT "teacher_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish_request" ADD CONSTRAINT "wish_request_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish_request" ADD CONSTRAINT "wish_request_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wish_request" ADD CONSTRAINT "wish_request_handled_by_user_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "teacher_link_teacher_idx" ON "teacher_link" USING btree ("organization_id","teacher_id");--> statement-breakpoint
CREATE INDEX "wish_request_organization_idx" ON "wish_request" USING btree ("organization_id");