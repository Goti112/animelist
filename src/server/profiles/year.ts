import { and, asc, between, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { anime, animeGenres, genres, listEntries } from "@/db/schema";
import { getProfileByUsername } from "./service";
import { visibleEntries } from "./stats";

const BEST = 6;
const TOP_GENRES = 5;

export type YearPage =
  | { kind: "private"; username: string }
  | {
      kind: "visible";
      username: string;
      isOwner: boolean;
      isPublic: boolean;
      /** Whether adult shows are counted, which only the owner sees. */
      hasAdult: boolean;
      /** Shows finished that year; the rest of the numbers are about these. */
      finished: number;
      episodes: number;
      /** Shows of unknown duration add nothing. */
      minutes: number;
      averageX10: number | null;
      /** How many were finished each month, from January. */
      months: number[];
      best: {
        animeId: number;
        anilistId: number;
        titleRomaji: string;
        titleEnglish: string | null;
        coverUrl: string | null;
        scoreX10: number;
      }[];
      genres: { name: string; count: number }[];
      /** Every year with something finished, latest first. */
      years: number[];
    };

interface Scope {
  includeAdult: boolean;
  now?: Date;
}

/** Leaves out dates that can only be slips; the year begins 14 hours earlier in Kiribati. */
function finishedEntries(userId: string, { includeAdult, now = new Date() }: Scope) {
  const thisYear = new Date(now.getTime() + 14 * 3_600_000).getUTCFullYear();
  return and(
    visibleEntries(userId, includeAdult),
    eq(listEntries.status, "completed"),
    between(listEntries.finishedAt, "1900-01-01", `${thisYear}-12-31`),
  );
}

/** The years with something finished that may be shown, latest first. */
export async function getYears(db: Db, userId: string, scope: Scope): Promise<number[]> {
  const year = sql<number>`extract(year from ${listEntries.finishedAt})::int`;
  const rows = await db
    .selectDistinct({ year })
    .from(listEntries)
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(finishedEntries(userId, scope))
    .orderBy(desc(year));
  return rows.map((row) => row.year);
}

/** What somebody finished in a year, as `viewerId` may see it; null if there is no such user. */
export async function getYearPage(
  db: Db,
  {
    username,
    viewerId,
    year,
    now,
  }: { username: string; viewerId: string | null; year: number; now?: Date },
): Promise<YearPage | null> {
  const profile = await getProfileByUsername(db, username);
  if (!profile) return null;
  const { userId } = profile;
  const isOwner = viewerId === userId;
  if (!profile.isPublic && !isOwner) return { kind: "private", username: profile.username };

  const scope = { includeAdult: isOwner, now };
  const thatYear = and(
    finishedEntries(userId, scope),
    between(listEntries.finishedAt, `${year}-01-01`, `${year}-12-31`),
  );
  const month = sql<number>`extract(month from ${listEntries.finishedAt})::int`;
  const [rows, best, topGenres, years] = await Promise.all([
    db
      .select({
        month,
        count: count(),
        episodes: sql`sum(${listEntries.progress})`.mapWith(Number),
        minutes:
          sql`coalesce(sum(${listEntries.progress}::bigint * ${anime.durationMin}), 0)`.mapWith(
            Number,
          ),
        scored: count(listEntries.scoreX10),
        scores: sql`coalesce(sum(${listEntries.scoreX10}), 0)`.mapWith(Number),
        adult: sql`count(*) filter (where ${anime.isAdult})`.mapWith(Number),
      })
      .from(listEntries)
      .innerJoin(anime, eq(anime.id, listEntries.animeId))
      .where(thatYear)
      .groupBy(month),
    db
      .select({
        animeId: listEntries.animeId,
        anilistId: anime.anilistId,
        titleRomaji: anime.titleRomaji,
        titleEnglish: anime.titleEnglish,
        coverUrl: anime.coverUrl,
        scoreX10: sql<number>`${listEntries.scoreX10}`,
      })
      .from(listEntries)
      .innerJoin(anime, eq(anime.id, listEntries.animeId))
      .where(and(thatYear, isNotNull(listEntries.scoreX10)))
      .orderBy(desc(listEntries.scoreX10), asc(listEntries.finishedAt), asc(listEntries.id))
      .limit(BEST),
    db
      .select({ name: genres.name, count: count() })
      .from(listEntries)
      .innerJoin(anime, eq(anime.id, listEntries.animeId))
      .innerJoin(animeGenres, eq(animeGenres.animeId, anime.id))
      .innerJoin(genres, eq(genres.id, animeGenres.genreId))
      .where(thatYear)
      .groupBy(genres.id)
      .orderBy(desc(count()), asc(genres.name))
      .limit(TOP_GENRES),
    getYears(db, userId, scope),
  ]);

  const months = Array<number>(12).fill(0);
  for (const row of rows) months[row.month - 1] = row.count;
  const total = (key: "count" | "episodes" | "minutes" | "scored" | "scores" | "adult") =>
    rows.reduce((sum, row) => sum + row[key], 0);
  return {
    kind: "visible",
    username: profile.username,
    isOwner,
    isPublic: profile.isPublic,
    hasAdult: total("adult") > 0,
    finished: total("count"),
    episodes: total("episodes"),
    minutes: total("minutes"),
    averageX10: total("scored") ? Math.round(total("scores") / total("scored")) : null,
    months,
    best,
    genres: topGenres,
    years,
  };
}
