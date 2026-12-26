CREATE TABLE "account_request" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"teacher_id" text NOT NULL,
	"email" text NOT NULL,
	"status" text DEFAULT 'nieuw' NOT NULL,
	"invitation_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account_request" ADD CONSTRAINT "account_request_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "account_request_teacher_idx" ON "account_request" USING btree ("organization_id","teacher_id");