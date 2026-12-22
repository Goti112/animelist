import {
  and,
  asc,
  count,
  eq,
  exists,
  gt,
  inArray,
  lt,
  ne,
  notInArray,
  type SQL,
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

export interface KnownShow {
  id: number;
  popularity: number | null;
  genres: string[];
}

/** The shows worth suggesting, with their genres. No adult ones. */
export async function getBestKnown(db: Db, limit = 2000): Promise<KnownShow[]> {
  const known = await db
    .select({ id: anime.id, popularity: anime.popularity })
    .from(anime)
    .where(eq(anime.isAdult, false))
    .orderBy(...bestKnownFirst)
    .limit(limit);
  const tags = await db
    .select({ animeId: animeGenres.animeId, name: genres.name })
    .from(animeGenres)
    .innerJoin(genres, eq(genres.id, animeGenres.genreId))
    .where(inArray(animeGenres.animeId, known.map((show) => show.id)));
  const byShow = new Map<number, string[]>(known.map((show) => [show.id, []]));
  for (const { animeId, name } of tags) byShow.get(animeId)!.push(name);
  return known.map((show) => ({ ...show, genres: byShow.get(show.id)! }));
}

/** Ids of those sharing genres with `show`, the closest and best known first. */
export function findSimilar(
  show: { id: number; genres: string[] },
  known: KnownShow[],
  limit = 60,
): number[] {
  const own = new Set(show.genres);
  return known
    .flatMap(({ id, popularity, genres }) => {
      const shared = genres.filter((genre) => own.has(genre)).length;
      if (!shared || id === show.id) return [];
      const likeness = shared / (own.size + genres.length - shared);
      return [{ id, weight: likeness * Math.log(2 + (popularity ?? 0)) }];
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map(({ id }) => id);
}

/**
 * The first of these shows, in their order, that `userId` has not started. A plan to watch
 * stays, or adding one from the page would make it vanish.
 */
export async function getUnstarted(
  db: Db,
  ids: number[],
  { userId, limit = 6 }: { userId: string | null; limit?: number },
): Promise<Anime[]> {
  if (!ids.length) return [];
  const started = db
    .select({ id: listEntries.animeId })
    .from(listEntries)
    .where(and(eq(listEntries.userId, userId ?? ""), ne(listEntries.status, "planning")));
  const rows = await db
    .select()
    .from(anime)
    .where(and(inArray(anime.id, ids), userId ? notInArray(anime.id, started) : undefined));
  const place = new Map(ids.map((id, i) => [id, i]));
  return rows.sort((a, b) => place.get(a.id)! - place.get(b.id)!).slice(0, limit);
}

/** The season `by` places after (or before) this one. */
export function shiftSeason({ season, year }: SeasonOfYear, by: number): SeasonOfYear {
  const index = year * 4 + SEASONS.indexOf(season) + by;
  return { season: SEASONS[index % 4], year: Math.floor(index / 4) };
}
