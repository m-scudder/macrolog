CREATE TYPE "public"."card_status" AS ENUM('suggested', 'active', 'hidden');--> statement-breakpoint
ALTER TABLE "saved_meals" ADD COLUMN "status" "card_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
UPDATE "saved_meals" SET "status" = 'hidden' WHERE "hidden" = true;
