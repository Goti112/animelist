ALTER TABLE "list_entries" ADD COLUMN "favorite_position" smallint;--> statement-breakpoint
ALTER TABLE "list_entries" ADD CONSTRAINT "list_entries_user_favorite_unique" UNIQUE("user_id","favorite_position");--> statement-breakpoint
ALTER TABLE "list_entries" ADD CONSTRAINT "list_entries_favorite_check" CHECK ("list_entries"."favorite_position" BETWEEN 1 AND 10);