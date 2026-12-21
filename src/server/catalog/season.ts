import type { Db } from "@/db/client";
import type { AniListClient, Season } from "@/server/anilist/client";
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

export async function syncSeasonPage(
  db: Db,
  client: AniListClient,
  season: Season,
  year: number,
  page: number,
): Promise<{ upserted: number; hasNextPage: boolean }> {
  const { media, hasNextPage } = await client.getSeason(season, year, page);
  for (const item of media) await upsertAnime(db, mapMedia(item));
  return { upserted: media.length, hasNextPage };
}
