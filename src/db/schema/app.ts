import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { anime } from "./catalog";

export const listStatus = pgEnum("list_status", [
  "watching",
  "completed",
  "planning",
  "paused",
  "dropped",
]);

export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  username: text("username").notNull().unique(),
  displayName: text("display_name"),
  isPublic: boolean("is_public").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Scores are stored x10 (7.5 -> 75): 10..100 in steps of 5.
const validScore = (col: { name: string }) =>
  sql.raw(`"${col.name}" IS NULL OR ("${col.name}" BETWEEN 10 AND 100 AND "${col.name}" % 5 = 0)`);

export const listEntries = pgTable(
  "list_entries",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    animeId: integer("anime_id")
      .notNull()
      .references(() => anime.id),
    status: listStatus("status").notNull(),
    progress: integer("progress").notNull().default(0),
    /** The episode it was on when marked as completed by hand, to go back if that was a slip. */
    progressBeforeCompleted: integer("progress_before_completed"),
    /** When it had been finished, kept on leaving "completed" to go back if that was a slip. */
    previousFinishedAt: date("previous_finished_at"),
    scoreX10: smallint("score_x10"),
    storyX10: smallint("story_x10"),
    animationX10: smallint("animation_x10"),
    musicX10: smallint("music_x10"),
    charactersX10: smallint("characters_x10"),
    /** Unused. To be dropped once no deployed version selects it. */
    isFavorite: boolean("is_favorite").notNull().default(false),
    /** 1–10 for the user's favourites, in the order shown; gaps are fine. */
    favoritePosition: smallint("favorite_position"),
    /**
     * When the user last moved the show to another status; null if an import did. Feeds the
     * activity of their followers. In milliseconds, like the JavaScript dates it is paged by.
     */
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true, precision: 3 }),
    startedAt: date("started_at"),
    finishedAt: date("finished_at"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("list_entries_user_anime_unique").on(t.userId, t.animeId),
    unique("list_entries_user_favorite_unique").on(t.userId, t.favoritePosition),
    index("list_entries_user_status_idx").on(t.userId, t.status),
    index("list_entries_anime_idx").on(t.animeId),
    index("list_entries_user_activity_idx").on(t.userId, t.statusChangedAt),
    check("list_entries_progress_check", sql`${t.progress} >= 0`),
    check("list_entries_favorite_check", sql`${t.favoritePosition} BETWEEN 1 AND 10`),
    check("list_entries_score_check", validScore(t.scoreX10)),
    check("list_entries_story_check", validScore(t.storyX10)),
    check("list_entries_animation_check", validScore(t.animationX10)),
    check("list_entries_music_check", validScore(t.musicX10)),
    check("list_entries_characters_check", validScore(t.charactersX10)),
  ],
);

export const follows = pgTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    followeeId: text("followee_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followeeId] }),
    index("follows_followee_idx").on(t.followeeId),
    check("follows_not_self_check", sql`${t.followerId} <> ${t.followeeId}`),
  ],
);

export type ListEntry = typeof listEntries.$inferSelect;
export type ListStatus = (typeof listStatus.enumValues)[number];
