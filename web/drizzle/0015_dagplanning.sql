CREATE TABLE "class_display" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"pictos" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"screen_token" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "class_display" ADD CONSTRAINT "class_display_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_display" ADD CONSTRAINT "class_display_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "class_display_screen_token_idx" ON "class_display" USING btree ("screen_token");