ALTER TABLE "school_data" ADD COLUMN "screen_token" text;--> statement-breakpoint
ALTER TABLE "school_data" ADD CONSTRAINT "school_data_screen_token_unique" UNIQUE("screen_token");