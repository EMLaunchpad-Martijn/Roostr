CREATE TABLE "stage_plan" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"placements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"visits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "stage_plan" ADD CONSTRAINT "stage_plan_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_plan" ADD CONSTRAINT "stage_plan_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;