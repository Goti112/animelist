import { getStepMetadata, RetryableError } from "workflow";
import { AniListRateLimitedError, AniListUnavailableError } from "@/server/anilist/client";
import { MalUnavailableError } from "@/server/mal/client";

const BACKOFF_MS = [5_000, 15_000, 60_000, 120_000];
const MAX_WAIT_MS = 300_000;

/** `maxRetries` for steps that call AniList or MyAnimeList: they ride out over three minutes. */
export const OUTAGE_RETRIES = BACKOFF_MS.length;

/**
 * Turns an outage of AniList or MyAnimeList into an error that retries the step later, after
 * the wait the source asks for or an increasing one. Other errors are returned as they are.
 * Call it inside a step.
 */
export function retryOutage(error: unknown): unknown {
  let asked: number | undefined;
  if (error instanceof AniListRateLimitedError || error instanceof MalUnavailableError) {
    asked = error.retryAfterMs;
  } else if (!(error instanceof AniListUnavailableError)) {
    return error;
  }
  const { attempt } = getStepMetadata();
  const wait = asked ?? BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length) - 1];
  return new RetryableError((error as Error).message, {
    retryAfter: Math.min(wait, MAX_WAIT_MS),
  });
}
