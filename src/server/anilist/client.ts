import { createFixtureAniListClient } from "./fixture-client";
import { GET_MEDIA, GET_SEASON, SEARCH } from "./queries";

const ENDPOINT = "https://graphql.anilist.co";
const DEFAULT_RETRY_AFTER_S = 60;

export type Season = "WINTER" | "SPRING" | "SUMMER" | "FALL";

/** The fields requested by `MEDIA_FIELDS`. */
export interface AniListMedia {
  id: number;
  idMal: number | null;
  title: { romaji: string | null; english: string | null; native: string | null };
  format: string | null;
  status: string | null;
  episodes: number | null;
  duration: number | null;
  season: string | null;
  seasonYear: number | null;
  coverImage: { extraLarge: string | null; large: string | null } | null;
  bannerImage: string | null;
  description: string | null;
  averageScore: number | null;
  genres: string[];
  studios: { nodes: { id: number; name: string; isAnimationStudio: boolean }[] };
  nextAiringEpisode: { airingAt: number; episode: number } | null;
}

export interface SeasonPage {
  media: AniListMedia[];
  hasNextPage: boolean;
}

export interface AniListClient {
  getMedia(anilistId: number): Promise<AniListMedia | null>;
  search(query: string, perPage?: number): Promise<AniListMedia[]>;
  getSeason(season: Season, year: number, page: number): Promise<SeasonPage>;
}

/** AniList is down, rate-limiting us or answering garbage: serve local data instead. */
export class AniListUnavailableError extends Error {
  override name = "AniListUnavailableError";
}

interface HttpClientOptions {
  fetch?: typeof fetch;
  maxRetries?: number;
  timeoutMs?: number;
}

function retryDelayMs(response: Response): number {
  const header = response.headers.get("Retry-After");
  const seconds = header === null ? NaN : Number(header);
  return (seconds >= 0 ? seconds : DEFAULT_RETRY_AFTER_S) * 1000;
}

export function createHttpAniListClient({
  fetch: doFetch = fetch,
  maxRetries = 2,
  timeoutMs = 10_000,
}: HttpClientOptions = {}): AniListClient {
  /** Resolves to null when AniList answers 404. */
  async function request<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      let body: { data?: T | null } | null = null;
      try {
        response = await doFetch(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ query, variables }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.ok) body = await response.json();
      } catch (cause) {
        throw new AniListUnavailableError("AniList request failed", { cause });
      }

      if (response.status === 404) return null;
      if (response.status === 429 && attempt < maxRetries) {
        const delay = retryDelayMs(response);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (!body?.data) {
        throw new AniListUnavailableError(`AniList answered ${response.status} without data`);
      }
      return body.data;
    }
  }

  return {
    async getMedia(anilistId) {
      const data = await request<{ Media: AniListMedia | null }>(GET_MEDIA, { id: anilistId });
      return data?.Media ?? null;
    },
    async search(query, perPage = 10) {
      const data = await request<{ Page: { media: AniListMedia[] } }>(SEARCH, {
        search: query,
        perPage,
      });
      return data?.Page.media ?? [];
    },
    async getSeason(season, year, page) {
      const data = await request<{
        Page: { pageInfo: { hasNextPage: boolean }; media: AniListMedia[] };
      }>(GET_SEASON, { season, year, page });
      return {
        media: data?.Page.media ?? [],
        hasNextPage: data?.Page.pageInfo.hasNextPage ?? false,
      };
    },
  };
}

/**
 * Fails fast by default, with no retries on a rate limit and a short timeout, so that pages
 * fall back to local data at once. Background jobs should pass more patient options.
 */
export function getAniListClient({
  maxRetries = 0,
  timeoutMs = 2_500,
}: Pick<HttpClientOptions, "maxRetries" | "timeoutMs"> = {}): AniListClient {
  return process.env.ANILIST_MOCK === "1"
    ? createFixtureAniListClient()
    : createHttpAniListClient({ maxRetries, timeoutMs });
}
