CREATE TABLE "school_logo" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"mime" text NOT NULL,
	"base64" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "school_logo" ADD CONSTRAINT "school_logo_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_logo" ADD CONSTRAINT "school_logo_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;