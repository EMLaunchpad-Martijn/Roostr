CREATE TABLE "school_data_history" (
	"organization_id" text NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp NOT NULL,
	"updated_by" text,
	"archived_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "school_data_history_organization_id_version_pk" PRIMARY KEY("organization_id","version")
);
--> statement-breakpoint
ALTER TABLE "school_data_history" ADD CONSTRAINT "school_data_history_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_data_history" ADD CONSTRAINT "school_data_history_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;