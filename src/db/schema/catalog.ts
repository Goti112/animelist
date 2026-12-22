import { boolean, index, integer, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";

export const anime = pgTable("anime", {
  id: serial("id").primaryKey(),
  anilistId: integer("anilist_id").notNull().unique(),
  malId: integer("mal_id").unique(),
  titleRomaji: text("title_romaji").notNull(),
  titleEnglish: text("title_english"),
  titleNative: text("title_native"),
  format: text("format"),
  status: text("status"),
  episodes: integer("episodes"),
  durationMin: integer("duration_min"),
  season: text("season"),
  seasonYear: integer("season_year"),
  coverUrl: text("cover_url"),
  bannerUrl: text("banner_url"),
  description: text("description"),
  averageScore: integer("average_score"),
  isAdult: boolean("is_adult").notNull().default(false),
  /** How many AniList users have it on their list. */
  popularity: integer("popularity"),
  nextAiringAt: timestamp("next_airing_at", { withTimezone: true }),
  nextAiringEpisode: integer("next_airing_episode"),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
}, (t) => [
  index("anime_season_idx").on(t.seasonYear, t.season),
  index("anime_next_airing_idx").on(t.nextAiringAt),
  // Finds a piece of a title anywhere in it. Needs the pg_trgm extension.
  // Without fastupdate Postgres keeps using it after a sync has changed thousands of titles.
  index("anime_titles_idx")
    .using(
      "gin",
      t.titleRomaji.op("gin_trgm_ops"),
      t.titleEnglish.op("gin_trgm_ops"),
      t.titleNative.op("gin_trgm_ops"),
    )
    .with({ fastupdate: false }),
]);

export const genres = pgTable("genres", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
});

export const animeGenres = pgTable(
  "anime_genres",
  {
    animeId: integer("anime_id")
      .notNull()
      .references(() => anime.id, { onDelete: "cascade" }),
    genreId: integer("genre_id")
      .notNull()
      .references(() => genres.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.animeId, t.genreId] }),
    index("anime_genres_genre_idx").on(t.genreId),
  ],
);

export const studios = pgTable("studios", {
  id: serial("id").primaryKey(),
  anilistId: integer("anilist_id").notNull().unique(),
  name: text("name").notNull(),
});

export const animeStudios = pgTable(
  "anime_studios",
  {
    animeId: integer("anime_id")
      .notNull()
      .references(() => anime.id, { onDelete: "cascade" }),
    studioId: integer("studio_id")
      .notNull()
      .references(() => studios.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.animeId, t.studioId] })],
);

export type Anime = typeof anime.$inferSelect;
export type NewAnime = typeof anime.$inferInsert;
