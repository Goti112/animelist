import { start } from "workflow/api";
import { getDb } from "@/db/client";
import { mapMedia } from "@/server/anilist/map";
import { upsertAnime } from "@/server/catalog/service";
import { waitForAniListSlot, withAniList } from "./anilist-budget";
import { OUTAGE_RETRIES } from "./retry";

export const FIRST_ANIME_YEAR = 1917;
/** AniList serves at most 5,000 results per query, 50 to a page. */
const MAX_PAGES = 100;

export const CATALOG_SCOPES = ["recent", "full"] as const;
export type CatalogScope = (typeof CATALOG_SCOPES)[number];

/** `recent` is last year to next year; `full` is every year with anime, announced ones too. */
export function catalogYears(scope: CatalogScope, now: Date): number[] {
  const year = now.getUTCFullYear();
  const [first, last] = scope === "recent" ? [year - 1, year + 1] : [FIRST_ANIME_YEAR, year + 2];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

export async function syncCatalogPage(
  year: number,
  page: number,
): Promise<{ upserted: number; hasNextPage: boolean }> {
  "use step";
  const { media, hasNextPage } = await withAniList((client) => client.getCatalogPage(year, page));
  for (const item of media) await upsertAnime(getDb(), mapMedia(item));
  return { upserted: media.length, hasNextPage };
}
syncCatalogPage.maxRetries = OUTAGE_RETRIES;

/** Stores the anime released in `year`; returns how many. */
export async function catalogYearWorkflow(year: number): Promise<number> {
  "use workflow";
  let upserted = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    await waitForAniListSlot();
    const result = await syncCatalogPage(year, page);
    upserted += result.upserted;
    if (!result.hasNextPage) break;
  }
  return upserted;
}

/** One child run per year, in turn, so each has its own short history and may fail alone. */
export async function catalogSyncWorkflow(
  scope: CatalogScope,
): Promise<{ years: number; upserted: number; failedYears: number[] }> {
  "use workflow";
  const years = catalogYears(scope, new Date());
  let upserted = 0;
  const failedYears: number[] = [];
  for (const year of years) {
    try {
      const run = await start(catalogYearWorkflow, [year]);
      upserted += await run.returnValue;
    } catch (error) {
      console.error(`Catalog sync failed for ${year}`, error);
      failedYears.push(year);
    }
  }
  return { years: years.length, upserted, failedYears };
}
