import {
  and,
  asc,
  count,
  eq,
  exists,
  getTableColumns,
  gt,
  inArray,
  lt,
  ne,
  notInArray,
  type SQL,
  sql,
} from "drizzle-orm";
import type { Db } from "@/db/client";
import { type Anime, anime, animeGenres, genres, listEntries } from "@/db/schema";
import { genreSlug } from "@/lib/genre";
import type { Season } from "@/server/anilist/client";
import { clampPage } from "@/server/list/service";
import { bestKnownFirst } from "./service";

export const SEASONS: Season[] = ["WINTER", "SPRING", "SUMMER", "FALL"];

export interface SeasonOfYear {
  season: Season;
  year: number;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type AiringShow = Anime & { nextAiringAt: Date };

/**
 * The catalog learns of the next episode once a day, so one that has aired since is taken to
 * air again a week later. Null when there is none, or the news is too old to tell.
 */
export function nextEpisode(
  show: Pick<Anime, "nextAiringAt" | "nextAiringEpisode" | "episodes">,
  now: Date,
): { at: Date; episode: number | null } | null {
  const { nextAiringAt: at, nextAiringEpisode: episode, episodes } = show;
  if (!at || at.getTime() <= now.getTime() - WEEK_MS) return null;
  if (at >= now) return { at, episode };
  const following = episode === null ? null : episode + 1;
  if (following !== null && episodes !== null && following > episodes) return null;
  return { at: new Date(at.getTime() + WEEK_MS), episode: following };
}

/** Shows with an episode in the 7 days after `now`, in order. */
export async function getAiringThisWeek(db: Db, now: Date): Promise<AiringShow[]> {
  const rows = await db
    .select()
    .from(anime)
    .where(
      and(
        eq(anime.isAdult, false),
        gt(anime.nextAiringAt, new Date(now.getTime() - WEEK_MS)),
        lt(anime.nextAiringAt, new Date(now.getTime() + WEEK_MS)),
      ),
    );
  return rows
    .flatMap((show): AiringShow[] => {
      const next = nextEpisode(show, now);
      return next ? [{ ...show, nextAiringAt: next.at, nextAiringEpisode: next.episode }] : [];
    })
    .sort((a, b) => a.nextAiringAt.getTime() - b.nextAiringAt.getTime() || a.id - b.id);
}

export interface ShowPage {
  shows: Anime[];
  page: number;
  pageCount: number;
}
type PageRequest = { page?: number; pageSize?: number };

/** One page of the shows that match, best known first; adult ones never do. */
async function pageOfShows(
  db: Db,
  matches: SQL | undefined,
  { page = 1, pageSize = 48 }: PageRequest,
): Promise<ShowPage> {
  const where = and(matches, eq(anime.isAdult, false));
  const [{ total }] = await db.select({ total: count() }).from(anime).where(where);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = clampPage(page, pageCount);
  const shows = await db
    .select()
    .from(anime)
    .where(where)
    .orderBy(...bestKnownFirst)
    .limit(pageSize)
    .offset((current - 1) * pageSize);
  return { shows, page: current, pageCount };
}

export async function getSeasonShows(
  db: Db,
  { season, year }: SeasonOfYear,
  request: PageRequest = {},
): Promise<ShowPage> {
  return pageOfShows(db, and(eq(anime.seasonYear, year), eq(anime.season, season)), request);
}

export interface Genre {
  name: string;
  slug: string;
}

/** Those with something to show: a genre of adult shows alone is left out. */
export async function getGenres(db: Db): Promise<Genre[]> {
  const shows = db
    .select({ id: anime.id })
    .from(animeGenres)
    .innerJoin(anime, eq(anime.id, animeGenres.animeId))
    .where(and(eq(animeGenres.genreId, genres.id), eq(anime.isAdult, false)));
  const rows = await db
    .select({ name: genres.name })
    .from(genres)
    .where(exists(shows))
    .orderBy(asc(genres.name));
  return rows.map(({ name }) => ({ name, slug: genreSlug(name) }));
}

/** Null when no genre has that slug. */
export async function getGenreShows(
  db: Db,
  slug: string,
  request: PageRequest = {},
): Promise<(ShowPage & { name: string }) | null> {
  // There are about twenty.
  const name = (await getGenres(db)).find((genre) => genre.slug === slug)?.name;
  if (!name) return null;
  const tagged = db
    .select({ id: animeGenres.animeId })
    .from(animeGenres)
    .innerJoin(genres, eq(genres.id, animeGenres.genreId))
    .where(eq(genres.name, name));
  return { name, ...(await pageOfShows(db, inArray(anime.id, tagged), request)) };
}

/**
 * Shows sharing genres with this one, the closest and best known first. Leaves out adult shows and, given `userId`, what they have
 * started: a plan to watch stays, or adding one from here would make it vanish.
 */
export async function getSimilarShows(
  db: Db,
  animeId: number,
  { userId, limit = 6 }: { userId?: string; limit?: number } = {},
): Promise<Anime[]> {
  const own = await db
    .select({ id: animeGenres.genreId })
    .from(animeGenres)
    .where(eq(animeGenres.animeId, animeId));
  if (!own.length) return [];
  const isShared = inArray(animeGenres.genreId, own.map((genre) => genre.id));
  const shared = sql<number>`count(*) filter (where ${isShared})`;
  const candidates = db
    .select({
      id: animeGenres.animeId,
      likeness: sql<number>`${shared}::float / (${own.length} + count(*) - ${shared})`.as("likeness"),
    })
    .from(animeGenres)
    .groupBy(animeGenres.animeId)
    .having(sql`${shared} > 0`)
    .as("candidates");
  const listed = db
    .select({ id: listEntries.animeId })
    .from(listEntries)
    .where(and(eq(listEntries.userId, userId ?? ""), ne(listEntries.status, "planning")));
  return db
    .select(getTableColumns(anime))
    .from(candidates)
    .innerJoin(anime, eq(anime.id, candidates.id))
    .where(
      and(
        ne(anime.id, animeId),
        eq(anime.isAdult, false),
        userId ? notInArray(anime.id, listed) : undefined,
      ),
    )
    .orderBy(
      // By genres alone, obscure specials that happen to share them all come first.
      sql`${candidates.likeness} * ln(2 + coalesce(${anime.popularity}, 0)) desc`,
      ...bestKnownFirst,
    )
    .limit(limit);
}

/** The season `by` places after (or before) this one. */
export function shiftSeason({ season, year }: SeasonOfYear, by: number): SeasonOfYear {
  const index = year * 4 + SEASONS.indexOf(season) + by;
  return { season: SEASONS[index % 4], year: Math.floor(index / 4) };
}
