import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AniListRateLimitedError,
  AniListUnavailableError,
  createHttpAniListClient,
  getAniListClient,
} from "@/server/anilist/client";
import finished from "./fixtures/frieren.json";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const found = () => json({ data: { Media: finished } });
const limited = (headers: Record<string, string> = { "Retry-After": "0" }) =>
  json({ data: null, errors: [{ message: "Too Many Requests." }] }, 429, headers);

/** Replies in order; a call beyond the last reply fails the test. */
function fakeFetch(...replies: (() => Response)[]) {
  return vi.fn<typeof fetch>(async () => {
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected extra request");
    return reply();
  });
}

const sentBody = (fetch: ReturnType<typeof fakeFetch>) =>
  JSON.parse(String(fetch.mock.calls[0][1]?.body)) as {
    query: string;
    variables: Record<string, unknown>;
  };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("createHttpAniListClient", () => {
  it("returns the media for an id", async () => {
    const fetch = fakeFetch(found);
    expect(await createHttpAniListClient({ fetch }).getMedia(154587)).toEqual(finished);
    expect(sentBody(fetch).variables).toEqual({ id: 154587 });
  });

  it("returns null when AniList answers 404", async () => {
    const fetch = fakeFetch(() => json({ data: { Media: null }, errors: [{ status: 404 }] }, 404));
    expect(await createHttpAniListClient({ fetch }).getMedia(1)).toBeNull();
  });

  it("searches non-adult anime", async () => {
    const fetch = fakeFetch(() => json({ data: { Page: { media: [finished] } } }));
    expect(await createHttpAniListClient({ fetch }).search("frieren", 5)).toEqual([finished]);
    const { query, variables } = sentBody(fetch);
    expect(variables).toEqual({ search: "frieren", perPage: 5 });
    expect(query).toContain("type: ANIME");
    expect(query).toContain("isAdult: false");
  });

  it("returns a season page and whether more follow", async () => {
    const fetch = fakeFetch(() =>
      json({ data: { Page: { pageInfo: { hasNextPage: true }, media: [finished] } } }),
    );
    expect(await createHttpAniListClient({ fetch }).getSeason("FALL", 2023, 2)).toEqual({
      media: [finished],
      hasNextPage: true,
    });
    expect(sentBody(fetch).variables).toEqual({ season: "FALL", year: 2023, page: 2 });
  });

  it("gets one page of what is airing", async () => {
    const fetch = fakeFetch(() =>
      json({ data: { Page: { pageInfo: { hasNextPage: false }, media: [finished] } } }),
    );
    expect(await createHttpAniListClient({ fetch }).getReleasing(3)).toEqual({
      media: [finished],
      hasNextPage: false,
    });
    expect(sentBody(fetch).variables).toEqual({ page: 3 });
    expect(sentBody(fetch).query).toContain("status: RELEASING");
  });

  it("retries after a 429", async () => {
    const fetch = fakeFetch(limited, found);
    expect(await createHttpAniListClient({ fetch }).getMedia(154587)).toEqual(finished);
  });

  it("waits 60 seconds when a 429 has no Retry-After", async () => {
    vi.useFakeTimers();
    const fetch = fakeFetch(() => limited({}), found);
    const result = createHttpAniListClient({ fetch }).getMedia(154587);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await result).toEqual(finished);
  });

  it("gives up once maxRetries is spent", async () => {
    const fetch = fakeFetch(limited, limited, limited);
    const client = createHttpAniListClient({ fetch, maxRetries: 2 });
    await expect(client.getMedia(1)).rejects.toBeInstanceOf(AniListUnavailableError);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["a 500", () => json({}, 500)],
    ["a 403, sent when the API is disabled", () => json({ data: null }, 403)],
    ["a body that is not JSON", () => new Response("<html>")],
    ["a 200 without data", () => json({ data: null, errors: [{ message: "x" }] })],
    [
      "a network error",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("reports AniList as unavailable on %s", async (_name, reply) => {
    const client = createHttpAniListClient({ fetch: fakeFetch(reply) });
    await expect(client.getMedia(1)).rejects.toBeInstanceOf(AniListUnavailableError);
  });

  it("reports AniList as unavailable when it never answers", async () => {
    const hanging: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    const client = createHttpAniListClient({ fetch: hanging, timeoutMs: 5 });
    await expect(client.getMedia(1)).rejects.toBeInstanceOf(AniListUnavailableError);
  });
});

describe("getAniListClient with ANILIST_MOCK=1", () => {
  it("serves the fixtures without touching the network", async () => {
    vi.stubEnv("ANILIST_MOCK", "1");
    const network = vi.spyOn(globalThis, "fetch");
    const client = getAniListClient();
    expect(await client.getMedia(154587)).toEqual(finished);
    expect(await client.getMedia(1)).toBeNull();
    expect((await client.search("FRIEREN")).map((m) => m.id)).toEqual([154587]);
    expect(await client.search("no such show")).toEqual([]);
    expect(await client.getSeason("FALL", 2023, 1)).toEqual({
      media: [finished],
      hasNextPage: false,
    });
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  });
});

describe("getAniListClient over HTTP", () => {
  it("does not wait out a rate limit by default, so pages answer at once", async () => {
    vi.stubEnv("ANILIST_MOCK", "");
    const network = vi.spyOn(globalThis, "fetch").mockImplementation(async () => limited());
    await expect(getAniListClient().getMedia(1)).rejects.toBeInstanceOf(AniListUnavailableError);
    expect(network).toHaveBeenCalledTimes(1);
    network.mockRestore();
  });

  it("retries when the caller asks for it", async () => {
    vi.stubEnv("ANILIST_MOCK", "");
    const network = vi.spyOn(globalThis, "fetch").mockImplementation(async () => limited());
    await expect(getAniListClient({ maxRetries: 2 }).getMedia(1)).rejects.toBeInstanceOf(
      AniListUnavailableError,
    );
    expect(network).toHaveBeenCalledTimes(3);
    network.mockRestore();
  });
});

describe("getAniListClient timeouts", () => {
  it("gives up on a silent AniList within 3 seconds, so pages fall back quickly", async () => {
    vi.stubEnv("ANILIST_MOCK", "");
    const network = vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const started = Date.now();
    await expect(getAniListClient().getMedia(1)).rejects.toBeInstanceOf(AniListUnavailableError);
    expect(Date.now() - started).toBeLessThan(3_500);
    network.mockRestore();
  }, 15_000);
});

const listEntry = {
  status: "COMPLETED",
  progress: 28,
  score: 9.3,
  startedAt: { year: 2023, month: 10, day: 1 },
  completedAt: { year: 2024, month: 3, day: 23 },
  media: finished,
};

describe("user lists, MAL ids and catalog pages", () => {
  it("getUserListChunk returns the entries of every list, custom ones too", async () => {
    const fetch = fakeFetch(() =>
      json({
        data: {
          MediaListCollection: {
            hasNextChunk: true,
            lists: [
              { isCustomList: false, entries: [listEntry] },
              { isCustomList: true, entries: [listEntry] },
            ],
          },
        },
      }),
    );
    const result = await createHttpAniListClient({ fetch }).getUserListChunk("x", 2);
    // A user can hide a show from the status lists, leaving it only in a custom one.
    expect(result).toEqual({ entries: [listEntry, listEntry], hasNextChunk: true });
    const { query, variables } = sentBody(fetch);
    expect(variables).toEqual({ userName: "x", chunk: 2, perChunk: 500 });
    expect(query).toContain("score(format: POINT_10_DECIMAL)");
  });

  it("getUserListChunk returns null on 404", async () => {
    const fetch = fakeFetch(() =>
      json({ data: { MediaListCollection: null }, errors: [{ status: 404 }] }, 404),
    );
    expect(await createHttpAniListClient({ fetch }).getUserListChunk("nobody", 1)).toBeNull();
  });

  it("getMediaByMalIds sends the ids and does not filter adult titles", async () => {
    const fetch = fakeFetch(() => json({ data: { Page: { media: [finished] } } }));
    expect(await createHttpAniListClient({ fetch }).getMediaByMalIds([1, 2])).toEqual([finished]);
    const { query, variables } = sentBody(fetch);
    expect(variables).toMatchObject({ idMal_in: [1, 2] });
    expect(query).not.toContain("isAdult:");
  });

  it("getCatalogPage filters by release year", async () => {
    const fetch = fakeFetch(() =>
      json({ data: { Page: { pageInfo: { hasNextPage: false }, media: [finished] } } }),
    );
    expect(await createHttpAniListClient({ fetch }).getCatalogPage(2023, 3)).toEqual({
      media: [finished],
      hasNextPage: false,
    });
    const { query, variables } = sentBody(fetch);
    expect(variables).toEqual({ startDateGreater: 20221231, startDateLesser: 20240000, page: 3 });
    expect(query).not.toContain("isAdult:");
  });

  it("a 429 left after maxRetries throws AniListRateLimitedError with the wait", async () => {
    const fetch = fakeFetch(() => limited({ "Retry-After": "7" }));
    const error = await createHttpAniListClient({ fetch, maxRetries: 0 })
      .getMedia(1)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AniListRateLimitedError);
    expect(error).toBeInstanceOf(AniListUnavailableError);
    expect((error as AniListRateLimitedError).retryAfterMs).toBe(7000);
  });

  it("the fixture client serves fixture_user and nothing else", async () => {
    vi.stubEnv("ANILIST_MOCK", "1");
    const client = getAniListClient();
    const list = await client.getUserListChunk("fixture_user", 1);
    expect(list?.entries).toHaveLength(2);
    expect(list?.hasNextChunk).toBe(false);
    expect(await client.getUserListChunk("someone", 1)).toBeNull();
    expect((await client.getMediaByMalIds([52991, 1])).map((m) => m.id)).toEqual([finished.id]);
    expect((await client.getCatalogPage(2023, 1)).media.map((m) => m.id)).toEqual([finished.id]);
  });
});
