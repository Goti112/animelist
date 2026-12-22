import { getDb } from "@/db/client";
import type { Season } from "@/server/anilist/client";
import { syncReleasingPage, syncSeasonPage } from "@/server/catalog/season";
import { waitForAniListSlot, withAniList } from "./anilist-budget";
import { OUTAGE_RETRIES } from "./retry";

const MAX_PAGES = 20;

async function syncPage(season: Season, year: number, page: number) {
  "use step";
  return withAniList((client) => syncSeasonPage(getDb(), client, season, year, page));
}
syncPage.maxRetries = OUTAGE_RETRIES;

async function syncReleasing(page: number) {
  "use step";
  return withAniList((client) => syncReleasingPage(getDb(), client, page));
}
syncReleasing.maxRetries = OUTAGE_RETRIES;

/** Stores the season's shows and whatever else is airing; a show in both counts twice. */
export async function seasonSyncWorkflow(
  season: Season,
  year: number,
): Promise<{ upserted: number }> {
  "use workflow";
  let upserted = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    await waitForAniListSlot();
    const result = await syncPage(season, year, page);
    upserted += result.upserted;
    if (!result.hasNextPage) break;
  }
  for (let page = 1; page <= MAX_PAGES; page++) {
    await waitForAniListSlot();
    const result = await syncReleasing(page);
    upserted += result.upserted;
    if (!result.hasNextPage) break;
  }
  return { upserted };
}
