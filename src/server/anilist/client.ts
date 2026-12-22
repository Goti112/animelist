import { createFixtureAniListClient } from "./fixture-client";
import {
  CATALOG_YEAR_PAGE,
  GET_MEDIA,
  GET_RELEASING,
  GET_SEASON,
  MEDIA_BY_MAL_IDS,
  SEARCH,
  USER_LIST,
} from "./queries";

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
  isAdult: boolean | null;
  /** How many AniList users have it on their list. */
  popularity: number | null;
  genres: string[];
  studios: { nodes: { id: number; name: string; isAnimationStudio: boolean }[] };
  nextAiringEpisode: { airingAt: number; episode: number } | null;
}

export interface SeasonPage {
  media: AniListMedia[];
  hasNextPage: boolean;
}

export type FuzzyDate = { year: number | null; month: number | null; day: number | null };

export interface AniListListEntry {
  status: "CURRENT" | "COMPLETED" | "PAUSED" | "DROPPED" | "PLANNING" | "REPEATING";
  progress: number;
  /** On a 0–10 scale with decimals; 0 means no score. */
  score: number;
  startedAt: FuzzyDate;
  completedAt: FuzzyDate;
  media: AniListMedia;
}

export interface UserListChunk {
  entries: AniListListEntry[];
  hasNextChunk: boolean;
}

export interface AniListClient {
  getMedia(anilistId: number): Promise<AniListMedia | null>;
  search(query: string, perPage?: number): Promise<AniListMedia[]>;
  getSeason(season: Season, year: number, page: number): Promise<SeasonPage>;
  /** Whatever is airing now, no matter when it started; 50 per page. */
  getReleasing(page: number): Promise<SeasonPage>;
  /**
   * Includes custom lists, which mostly repeat shows of the status lists but can also have
   * shows of their own. Null when the user does not exist or the list is private (AniList answers 404 to both).
   */
  getUserListChunk(username: string, chunk: number): Promise<UserListChunk | null>;
  /** Up to 50 MAL ids per call; adult titles included. */
  getMediaByMalIds(malIds: number[]): Promise<AniListMedia[]>;
  /** Anime whose release date falls in `year`, 50 per page; adult titles included. */
  getCatalogPage(year: number, page: number): Promise<SeasonPage>;
}

/** AniList is down, rate-limiting us or answering garbage: serve local data instead. */
export class AniListUnavailableError extends Error {
  override name = "AniListUnavailableError";
}

/** A 429 that is still there after the client's own retries; `retryAfterMs` is AniList's wait. */
export class AniListRateLimitedError extends AniListUnavailableError {
  override name = "AniListRateLimitedError";
  constructor(readonly retryAfterMs: number) {
    super(`AniList rate limit, retry after ${retryAfterMs} ms`);
  }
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
      if (response.status === 429) {
        const delay = retryDelayMs(response);
        if (attempt >= maxRetries) throw new AniListRateLimitedError(delay);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      if (!body?.data) {
        throw new AniListUnavailableError(`AniList answered ${response.status} without data`);
      }
      return body.data;
    }
  }

  async function requestPage(
    query: string,
    variables: Record<string, unknown>,
  ): Promise<SeasonPage> {
    const data = await request<{
      Page: { pageInfo: { hasNextPage: boolean }; media: AniListMedia[] };
    }>(query, variables);
    return {
      media: data?.Page.media ?? [],
      hasNextPage: data?.Page.pageInfo.hasNextPage ?? false,
    };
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
    getSeason: (season, year, page) => requestPage(GET_SEASON, { season, year, page }),
    getReleasing: (page) => requestPage(GET_RELEASING, { page }),
    async getUserListChunk(username, chunk) {
      const data = await request<{
        MediaListCollection: {
          hasNextChunk: boolean;
          lists: { entries: AniListListEntry[] }[];
        } | null;
      }>(USER_LIST, { userName: username, chunk, perChunk: 500 });
      const collection = data?.MediaListCollection;
      if (!collection) return null;
      return {
        entries: collection.lists.flatMap((l) => l.entries),
        hasNextChunk: collection.hasNextChunk,
      };
    },
    async getMediaByMalIds(malIds) {
      const data = await request<{ Page: { media: AniListMedia[] } }>(MEDIA_BY_MAL_IDS, {
        idMal_in: malIds,
      });
      return data?.Page.media ?? [];
    },
    getCatalogPage: (year, page) =>
      requestPage(CATALOG_YEAR_PAGE, {
        startDateGreater: (year - 1) * 10000 + 1231,
        startDateLesser: (year + 1) * 10000,
        page,
      }),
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
