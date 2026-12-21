import { experimental_rateLimit, RetryableError } from "workflow";
import {
  type AniListClient,
  AniListRateLimitedError,
  getAniListClient,
} from "@/server/anilist/client";

/**
 * AniList allows about 30 requests a minute. All background work shares this key, so together
 * it stays under 24 in any minute and leaves the rest to search and anime pages. The settings
 * of a key must be the same everywhere; to change them, change the key too.
 */
export const ANILIST_BUDGET = { key: "anilist", limit: 20, period: "1m", burst: 5 } as const;

/** Call it from a workflow, not a step, before each step that asks AniList for something. */
export async function waitForAniListSlot(): Promise<void> {
  await experimental_rateLimit(ANILIST_BUDGET);
}

/** Runs an AniList call inside a step, leaving retries to the workflow. */
export async function withAniList<T>(call: (client: AniListClient) => Promise<T>): Promise<T> {
  try {
    return await call(getAniListClient({ maxRetries: 0, timeoutMs: 10_000 }));
  } catch (error) {
    if (!(error instanceof AniListRateLimitedError)) throw error;
    throw new RetryableError(error.message, { retryAfter: error.retryAfterMs });
  }
}
