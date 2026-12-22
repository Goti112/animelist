import type { Db } from "@/db/client";
import type { AniListClient, Season, SeasonPage } from "@/server/anilist/client";
import { mapMedia } from "@/server/anilist/map";
import { upsertAnime } from "./service";

const SEASONS: Season[] = ["WINTER", "SPRING", "SUMMER", "FALL"];

/** AniList seasons, in UTC. December opens the next year's winter. */
export function currentSeason(date: Date): { season: Season; year: number } {
  const month = date.getUTCMonth();
  const isDecember = month === 11;
  return {
    season: SEASONS[Math.floor(((month + 1) % 12) / 3)],
    year: date.getUTCFullYear() + (isDecember ? 1 : 0),
  };
}

type SyncedPage = { upserted: number; hasNextPage: boolean };

async function store(db: Db, { media, hasNextPage }: SeasonPage): Promise<SyncedPage> {
  for (const item of media) await upsertAnime(db, mapMedia(item));
  return { upserted: media.length, hasNextPage };
}

export async function syncSeasonPage(
  db: Db,
  client: AniListClient,
  season: Season,
  year: number,
  page: number,
): Promise<SyncedPage> {
  return store(db, await client.getSeason(season, year, page));
}

/**
 * Refreshes the next episode of shows from other seasons too: those that never stop, and last
 * season's finales, which air when the calendar already says it is over.
 */
export async function syncReleasingPage(
  db: Db,
  client: AniListClient,
  page: number,
): Promise<SyncedPage> {
  return store(db, await client.getReleasing(page));
}
