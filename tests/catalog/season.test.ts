import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/cron/sync-season/route";
import { type Db, setDb } from "@/db/client";
import { anime } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { type AniListClient, type AniListMedia } from "@/server/anilist/client";
import { currentSeason, syncSeason } from "@/server/catalog/season";
import frieren from "../anilist/fixtures/frieren.json";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

const media = (id: number): AniListMedia => ({ ...frieren, id, idMal: null });

/** Serves `pages` in order; asking past the last one fails the test. */
function seasonClient(pages: AniListMedia[][]) {
  const requests: unknown[][] = [];
  const client: AniListClient = {
    getMedia: () => Promise.reject(new Error("not used")),
    search: () => Promise.reject(new Error("not used")),
    async getSeason(...args) {
      requests.push(args);
      const page = args[2];
      if (page > pages.length) throw new Error(`unexpected page ${page}`);
      return { media: pages[page - 1], hasNextPage: page < pages.length };
    },
  };
  return { client, requests };
}

describe("currentSeason", () => {
  it.each([
    ["2026-12-17T00:00:00Z", "WINTER", 2027],
    ["2027-02-28T23:59:59Z", "WINTER", 2027],
    ["2026-03-01T00:00:00Z", "SPRING", 2026],
    ["2026-06-01T00:00:00Z", "SUMMER", 2026],
    ["2026-09-01T00:00:00Z", "FALL", 2026],
    ["2026-11-30T23:59:59Z", "FALL", 2026],
    // Already December in UTC, still November further west.
    ["2026-11-30T22:00:00-05:00", "WINTER", 2027],
  ])("%s is %s %i", (date, season, year) => {
    expect(currentSeason(new Date(date))).toEqual({ season, year });
  });
});

describe("syncSeason", () => {
  it("stores every page and stops at the last one", async () => {
    const { client, requests } = seasonClient([[media(1), media(2)], [media(3)]]);
    expect(await syncSeason(db, client, "WINTER", 2027)).toEqual({ upserted: 3 });
    expect(requests).toEqual([
      ["WINTER", 2027, 1],
      ["WINTER", 2027, 2],
    ]);
    expect(await db.select().from(anime)).toHaveLength(3);
  });

  it("stops at maxPages", async () => {
    const { client } = seasonClient([[media(1)], [media(2)], [media(3)]]);
    expect(await syncSeason(db, client, "WINTER", 2027, { maxPages: 2 })).toEqual({ upserted: 2 });
  });
});

describe("GET /api/cron/sync-season", () => {
  const SECRET = "test-cron-secret-123";
  const call = (authorization?: string) =>
    GET(
      new Request("http://localhost/api/cron/sync-season", {
        headers: authorization ? { authorization } : {},
      }),
    );

  beforeEach(() => {
    setDb(db);
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.stubEnv("ANILIST_MOCK", "1");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2023-10-15T00:00:00Z") });
  });

  afterEach(() => {
    setDb(undefined);
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([undefined, "Bearer wrong", SECRET])("rejects authorization %s", async (header) => {
    expect((await call(header)).status).toBe(401);
    expect(await db.select().from(anime)).toHaveLength(0);
  });

  it("rejects everything when CRON_SECRET is not configured", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    expect((await call("Bearer undefined")).status).toBe(401);
  });

  it("syncs the current season", async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ upserted: 1 });
    expect((await db.select().from(anime))[0].anilistId).toBe(frieren.id);
  });

  it("answers 503 when AniList is down", async () => {
    vi.stubEnv("ANILIST_MOCK", "");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("", { status: 500 }));
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
  });
});
