CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "anime_titles_idx" ON "anime" USING gin ("title_romaji" gin_trgm_ops,"title_english" gin_trgm_ops,"title_native" gin_trgm_ops) WITH (fastupdate=false);--> statement-breakpoint
CREATE INDEX "anime_genres_genre_idx" ON "anime_genres" USING btree ("genre_id");--> statement-breakpoint
CREATE INDEX "list_entries_anime_idx" ON "list_entries" USING btree ("anime_id");