import { and, asc, count, eq, exists, gt, inArray, lt, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { type Anime, anime, animeGenres, genres } from "@/db/schema";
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
 * Shows with an episode in the 7 days after `now`, in order. The catalog learns of the next
 * episode once a day, so one that has aired since is taken to air again a week later.
 */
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
      const at = show.nextAiringAt!;
      if (at >= now) return [{ ...show, nextAiringAt: at }];
      const episode = show.nextAiringEpisode === null ? null : show.nextAiringEpisode + 1;
      if (episode !== null && show.episodes !== null && episode > show.episodes) return [];
      return [
        { ...show, nextAiringAt: new Date(at.getTime() + WEEK_MS), nextAiringEpisode: episode },
      ];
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

/** The season `by` places after (or before) this one. */
export function shiftSeason({ season, year }: SeasonOfYear, by: number): SeasonOfYear {
  const index = year * 4 + SEASONS.indexOf(season) + by;
  return { season: SEASONS[index % 4], year: Math.floor(index / 4) };
}
