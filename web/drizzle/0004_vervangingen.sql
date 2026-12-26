CREATE TABLE "substitution_day" (
	"organization_id" text NOT NULL,
	"date" date NOT NULL,
	"absences" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"substitutions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "substitution_day_organization_id_date_pk" PRIMARY KEY("organization_id","date")
);
--> statement-breakpoint
ALTER TABLE "substitution_day" ADD CONSTRAINT "substitution_day_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "substitution_day" ADD CONSTRAINT "substitution_day_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;