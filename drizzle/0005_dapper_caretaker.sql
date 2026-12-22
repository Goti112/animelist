ALTER TABLE "anime" ADD COLUMN "popularity" integer;--> statement-breakpoint
CREATE INDEX "anime_season_idx" ON "anime" USING btree ("season_year","season");--> statement-breakpoint
CREATE INDEX "anime_next_airing_idx" ON "anime" USING btree ("next_airing_at");