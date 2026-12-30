CREATE TABLE "user_tutorial" (
	"user_id" text PRIMARY KEY NOT NULL,
	"skipped" boolean DEFAULT false NOT NULL,
	"done_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_tutorial" ADD CONSTRAINT "user_tutorial_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Wie al een account had voor de rondleiding bestond, krijgt ze niet alsnog te zien.
INSERT INTO "user_tutorial" ("user_id", "skipped", "done_at") SELECT "id", true, now() FROM "user";
