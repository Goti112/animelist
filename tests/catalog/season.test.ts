import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { start } from "workflow/api";
import { GET } from "@/app/api/cron/sync-season/route";
import type { Db } from "@/db/client";
import { anime } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { unusedAniList } from "../helpers/anilist";
import { type AniListClient, type AniListMedia } from "@/server/anilist/client";
import { currentSeason, syncSeasonPage } from "@/server/catalog/season";
import { seasonSyncWorkflow } from "@/workflows/season";
import frieren from "../anilist/fixtures/frieren.json";

vi.mock("workflow/api", () => ({ start: vi.fn() }));

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

const media = (id: number): AniListMedia => ({ ...frieren, id, idMal: null });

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

describe("syncSeasonPage", () => {
  it("stores one page and says whether there are more", async () => {
    const getSeason = vi.fn<AniListClient["getSeason"]>(async (_season, _year, page) => ({
      media: page === 1 ? [media(1), media(2)] : [media(3)],
      hasNextPage: page === 1,
    }));
    const client = { ...unusedAniList, getSeason };
    expect(await syncSeasonPage(db, client, "WINTER", 2027, 1)).toEqual({
      upserted: 2,
      hasNextPage: true,
    });
    expect(getSeason).toHaveBeenCalledExactlyOnceWith("WINTER", 2027, 1);
    expect(await db.select().from(anime)).toHaveLength(2);
    expect(await syncSeasonPage(db, client, "WINTER", 2027, 2)).toEqual({
      upserted: 1,
      hasNextPage: false,
    });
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
    vi.mocked(start).mockReset();
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2023-10-15T00:00:00Z") });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it.each([undefined, "Bearer wrong", SECRET])("rejects authorization %s", async (header) => {
    expect((await call(header)).status).toBe(401);
    expect(start).not.toHaveBeenCalled();
  });

  it("rejects everything when CRON_SECRET is not configured", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    expect((await call("Bearer undefined")).status).toBe(401);
  });

  it("starts the season sync", async () => {
    vi.mocked(start).mockResolvedValue({ runId: "run-1" } as never);
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ runId: "run-1" });
    expect(start).toHaveBeenCalledExactlyOnceWith(seasonSyncWorkflow, ["FALL", 2023]);
  });
});
