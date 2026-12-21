import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, setDb } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { AniListUnavailableError } from "@/server/anilist/client";
import { mapMedia } from "@/server/anilist/map";
import { upsertAnime } from "@/server/catalog/service";
import { createImportJob, getLatestImport } from "@/server/import/jobs";
import type { ImportedEntry } from "@/server/import/normalize";
import { importErrorCode, mergeBatch, resolveMalIds } from "@/workflows/import";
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
    await mergeBatch(created.job.id, "a", [
      { anime: { id: animeId, episodes: 12 }, entry: entry(1) },
      { anime: null, entry: entry(2) },
      { anime: { id: 999_999, episodes: 12 }, entry: entry(3) },
    ]);
    expect(await getLatestImport(db, "a")).toMatchObject({
      processed: 3,
      added: 1,
      updated: 0,
      unchanged: 0,
      skipped: [
        { ref: "mal:2", title: "Show 2", reason: "not_on_anilist" },
        { ref: "mal:3", title: "Show 3", reason: "failed" },
      ],
    });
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
