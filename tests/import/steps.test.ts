import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, setDb } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { AniListUnavailableError } from "@/server/anilist/client";
import { mapMedia } from "@/server/anilist/map";
import { upsertAnime } from "@/server/catalog/service";
import { createImportJob, failImport, getLatestImport } from "@/server/import/jobs";
import type { ImportedEntry } from "@/server/import/normalize";
import { getUserList } from "@/server/list/service";
import { fetchAndStoreByMalIds, importErrorCode, mergeBatch, resolveMalIds } from "@/workflows/import";
import frieren from "../anilist/fixtures/frieren.json";
import { addAnime, addUser } from "../helpers/seed";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  setDb(db);
  await addUser(db, "a");
});

afterEach(() => {
  setDb(undefined);
  vi.restoreAllMocks();
});

const entry = (malId: number): ImportedEntry => ({
  malId,
  anilistId: null,
  title: `Show ${malId}`,
  status: "watching",
  progress: 3,
  scoreX10: null,
  startedAt: null,
  finishedAt: null,
});

describe("mergeBatch", () => {
  it("counts what it merged and what it had to skip", async () => {
    const created = await createImportJob(db, "a", { source: "mal" });
    const animeId = await addAnime(db, 12);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await mergeBatch(created.job.id, "a", [
      { anime: { id: animeId, episodes: 12 }, entry: entry(1) },
      { anime: null, entry: entry(2) },
      { skipped: { ref: "mal:4", title: "Odd", reason: "failed" } },
      { anime: { id: 999_999, episodes: 12 }, entry: entry(3) },
    ], 0);
    expect(await getLatestImport(db, "a")).toMatchObject({
      processed: 4,
      added: 1,
      updated: 0,
      unchanged: 0,
      skipped: [
        { ref: "mal:2", title: "Show 2", reason: "not_on_anilist" },
        { ref: "mal:4", title: "Odd", reason: "failed" },
        { ref: "mal:3", title: "Show 3", reason: "failed" },
      ],
    });
  });
});

describe("mergeBatch, when something goes wrong", () => {
  const batchOf = async (count: number) => {
    const items = [];
    for (let i = 1; i <= count; i++) {
      items.push({ anime: { id: await addAnime(db, 12), episodes: 12 }, entry: entry(i) });
    }
    return items;
  };
  const jobOf = async () => (await createImportJob(db, "a", { source: "mal" })).job.id;

  it("keeps the first of two entries for the same show, and everything else", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const jobId = await jobOf();
    const [first, second] = await batchOf(2);
    await mergeBatch(jobId, "a", [first, { ...first, entry: entry(9) }, second], 0);
    expect(await getUserList(db, "a")).toHaveLength(2);
    expect(await getLatestImport(db, "a")).toMatchObject({ processed: 3, added: 2, unchanged: 1 });
  });

  it("saves nothing of a batch cut short, so that the step can be retried", async () => {
    const jobId = await jobOf();
    const [first, second] = await batchOf(2);
    const lost = {
      anime: second.anime,
      get entry(): ImportedEntry {
        throw new Error("Connection terminated unexpectedly");
      },
    };
    await expect(mergeBatch(jobId, "a", [first, lost], 0)).rejects.toThrow("Connection terminated");
    expect(await getUserList(db, "a")).toEqual([]);
    expect(await getLatestImport(db, "a")).toMatchObject({ processed: 0, skipped: [] });

    await mergeBatch(jobId, "a", [first, second], 0);
    expect(await getLatestImport(db, "a")).toMatchObject({ processed: 2, added: 2 });
  });

  it("counts a batch once, even if its step runs again", async () => {
    const jobId = await jobOf();
    const items = await batchOf(2);
    await mergeBatch(jobId, "a", items, 0);
    await mergeBatch(jobId, "a", items, 0);
    expect(await getLatestImport(db, "a")).toMatchObject({ processed: 2, added: 2, unchanged: 0 });
  });

  it("stops once the import was given up on", async () => {
    const jobId = await jobOf();
    await failImport(db, jobId, "interrupted");
    await expect(mergeBatch(jobId, "a", await batchOf(1), 0)).rejects.toThrow("no longer active");
    expect(await getUserList(db, "a")).toEqual([]);
  });
});

describe("fetchAndStoreByMalIds", () => {
  it("marks a show it cannot store as failed and keeps the rest", async () => {
    const odd = { ...frieren, id: 1, idMal: 1, description: "a\0b" };
    vi.stubEnv("ANILIST_MOCK", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ data: { Page: { media: [odd, frieren] } } }),
    );
    expect(await fetchAndStoreByMalIds([1, 52991])).toEqual({
      1: "failed",
      52991: { id: expect.any(Number), episodes: 28 },
    });
    vi.unstubAllEnvs();
  });
});

describe("resolveMalIds", () => {
  it("maps only the shows in the catalog", async () => {
    const row = await upsertAnime(db, mapMedia(frieren));
    expect(await resolveMalIds([52991, 1])).toEqual({ 52991: { id: row.id, episodes: 28 } });
    expect(await resolveMalIds([])).toEqual({});
  });
});

describe("importErrorCode", () => {
  it("finds the reason through wrapped errors", () => {
    const down = new AniListUnavailableError("down");
    expect(importErrorCode(down)).toBe("source_unavailable");
    expect(importErrorCode(new Error("step failed", { cause: down }))).toBe("source_unavailable");
    expect(importErrorCode(new Error("list_private"))).toBe("list_private");
    expect(importErrorCode(new TypeError("x is not a function"))).toBe("unexpected");
    expect(importErrorCode("?")).toBe("unexpected");
  });
});
