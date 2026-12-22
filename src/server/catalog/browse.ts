import { and, count, eq, gt, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { type Anime, anime } from "@/db/schema";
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

export async function getSeasonShows(
  db: Db,
  { season, year }: SeasonOfYear,
  { page = 1, pageSize = 48 }: { page?: number; pageSize?: number } = {},
): Promise<{ shows: Anime[]; page: number; pageCount: number }> {
  const inSeason = and(
    eq(anime.seasonYear, year),
    eq(anime.season, season),
    eq(anime.isAdult, false),
  );
  const [{ total }] = await db.select({ total: count() }).from(anime).where(inSeason);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = clampPage(page, pageCount);
  const shows = await db
    .select()
    .from(anime)
    .where(inSeason)
    .orderBy(...bestKnownFirst)
    .limit(pageSize)
    .offset((current - 1) * pageSize);
  return { shows, page: current, pageCount };
}

/** The season `by` places after (or before) this one. */
export function shiftSeason({ season, year }: SeasonOfYear, by: number): SeasonOfYear {
  const index = year * 4 + SEASONS.indexOf(season) + by;
  return { season: SEASONS[index % 4], year: Math.floor(index / 4) };
}
