ALTER TABLE "anime" ADD COLUMN "is_adult" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Marks what we can tell right away; the next catalog sync fills in the rest.
UPDATE "anime" SET "is_adult" = true WHERE "id" IN (SELECT ag."anime_id" FROM "anime_genres" ag JOIN "genres" g ON g."id" = ag."genre_id" WHERE g."name" = 'Hentai');
