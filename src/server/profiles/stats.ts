import { and, asc, count, desc, eq, isNotNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  anime,
  animeGenres,
  animeStudios,
  genres,
  listEntries,
  type ListStatus,
  studios,
} from "@/db/schema";
import { LIST_STATUSES } from "@/lib/list-status";

const TOP = 5;
/** 1 to 10 in steps of 0.5, stored x10. */
const SCORE_STEPS = Array.from({ length: 19 }, (_, i) => 10 + i * 5);

export interface ProfileStats {
  byStatus: Record<ListStatus, number>;
  episodes: number;
  /** Shows of unknown duration add nothing. */
  minutes: number;
  /** Rounded, so it reads as one decimal; null without scores. */
  averageX10: number | null;
  /** Every step, also those nobody used. */
  scores: { scoreX10: number; count: number }[];
  /** The most watched, planned shows aside. */
  genres: { name: string; count: number }[];
  studios: { name: string; count: number }[];
}

/** The entries of `userId` that may be shown; needs `anime` joined. */
export const visibleEntries = (userId: string, includeAdult: boolean) =>
  and(eq(listEntries.userId, userId), includeAdult ? undefined : eq(anime.isAdult, false));

export async function getProfileStats(
  db: Db,
  userId: string,
  { includeAdult }: { includeAdult: boolean },
): Promise<ProfileStats> {
  const visible = visibleEntries(userId, includeAdult);
  const watched = and(visible, ne(listEntries.status, "planning"));

  const [statusRows, scoreRows, topGenres, topStudios] = await Promise.all([
    db
      .select({
        status: listEntries.status,
        count: count(),
        episodes: sql`sum(${listEntries.progress})`.mapWith(Number),
        minutes:
          sql`coalesce(sum(${listEntries.progress}::bigint * ${anime.durationMin}), 0)`.mapWith(
            Number,
          ),
      })
      .from(listEntries)
      .innerJoin(anime, eq(anime.id, listEntries.animeId))
      .where(visible)
      .groupBy(listEntries.status),
    db
      .select({ scoreX10: listEntries.scoreX10, count: count() })
      .from(listEntries)
      .innerJoin(anime, eq(anime.id, listEntries.animeId))
      .where(and(visible, isNotNull(listEntries.scoreX10)))
      .groupBy(listEntries.scoreX10),
    db
      .select({ name: genres.name, count: count() })
      .from(listEntries)
      .innerJoin(anime, eq(anime.id, listEntries.animeId))
      .innerJoin(animeGenres, eq(animeGenres.animeId, anime.id))
      .innerJoin(genres, eq(genres.id, animeGenres.genreId))
      .where(watched)
      .groupBy(genres.id)
      .orderBy(desc(count()), asc(genres.name))
      .limit(TOP),
    db
      .select({ name: studios.name, count: count() })
      .from(listEntries)
      .innerJoin(anime, eq(anime.id, listEntries.animeId))
      .innerJoin(animeStudios, eq(animeStudios.animeId, anime.id))
      .innerJoin(studios, eq(studios.id, animeStudios.studioId))
      .where(watched)
      .groupBy(studios.id)
      .orderBy(desc(count()), asc(studios.name))
      .limit(TOP),
  ]);

  const byStatus = Object.fromEntries(LIST_STATUSES.map((s) => [s, 0])) as Record<ListStatus, number>;
  let episodes = 0;
  let minutes = 0;
  for (const row of statusRows) {
    byStatus[row.status] = row.count;
    episodes += row.episodes;
    minutes += row.minutes;
  }

  const countOf = new Map(scoreRows.map((row) => [row.scoreX10, row.count]));
  const scores = SCORE_STEPS.map((scoreX10) => ({ scoreX10, count: countOf.get(scoreX10) ?? 0 }));
  const scored = scores.reduce((sum, step) => sum + step.count, 0);
  const total = scores.reduce((sum, step) => sum + step.scoreX10 * step.count, 0);

  return {
    byStatus,
    episodes,
    minutes,
    averageX10: scored ? Math.round(total / scored) : null,
    scores,
    genres: topGenres,
    studios: topStudios,
  };
}
