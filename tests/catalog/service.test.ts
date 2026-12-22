import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { anime } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { unusedAniList } from "../helpers/anilist";
import {
  type AniListClient,
  type AniListMedia,
  AniListUnavailableError,
} from "@/server/anilist/client";
import { mapMedia } from "@/server/anilist/map";
import {
  getAnime,
  getAnimeWithGenresStudios,
  searchCatalog,
  upsertAnime,
} from "@/server/catalog/service";
import frieren from "../anilist/fixtures/frieren.json";
import onePiece from "../anilist/fixtures/one-piece.json";

const DAY_MS = 24 * 60 * 60 * 1000;

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

function media(id: number, romaji: string, extra: Partial<AniListMedia> = {}): AniListMedia {
  return {
    ...frieren,
    id,
    idMal: null,
    title: { romaji, english: null, native: null },
    ...extra,
  };
}

/** In-memory AniList holding `items`; `down` makes every call fail. */
function fakeClient(items: AniListMedia[], { down = false } = {}) {
  const calls = { getMedia: 0, search: 0 };
  const client: AniListClient = {
    ...unusedAniList,
    async getMedia(id) {
      calls.getMedia++;
      if (down) throw new AniListUnavailableError("down");
      return items.find((m) => m.id === id) ?? null;
    },
    async search() {
      calls.search++;
      if (down) throw new AniListUnavailableError("down");
      return items;
    },
    async getSeason() {
      throw new Error("not used by the catalog service");
    },
  };
  return { client, calls };
}

const store = (m: AniListMedia) => upsertAnime(db, mapMedia(m));

async function storeSyncedDaysAgo(m: AniListMedia, days: number) {
  const row = await store(m);
  await db
    .update(anime)
    .set({ syncedAt: new Date(Date.now() - days * DAY_MS) })
    .where(eq(anime.id, row.id));
}

describe("upsertAnime", () => {
  it("keeps one row and replaces genres and studios on a second upsert", async () => {
    const first = await store(frieren);
    const second = await store({
      ...frieren,
      episodes: 30,
      genres: ["Drama", "Mystery"],
      studios: { nodes: [{ id: 99, name: "Other", isAnimationStudio: true }] },
    });
    expect(second.id).toBe(first.id);
    expect(await db.select().from(anime)).toHaveLength(1);
    const full = await getAnimeWithGenresStudios(db, first.id);
    expect(full?.episodes).toBe(30);
    expect(full?.genres).toEqual(["Drama", "Mystery"]);
    expect(full?.studios).toEqual([{ anilistId: 99, name: "Other" }]);
  });

  it("accepts a show without genres or studios", async () => {
    const row = await store({ ...frieren, genres: [], studios: { nodes: [] } });
    const full = await getAnimeWithGenresStudios(db, row.id);
    expect(full).toMatchObject({ genres: [], studios: [] });
  });

  it("accepts a studio listed twice", async () => {
    const studio = { id: 11, name: "MADHOUSE", isAnimationStudio: true };
    const row = await store({ ...frieren, studios: { nodes: [studio, studio] } });
    expect((await getAnimeWithGenresStudios(db, row.id))?.studios).toHaveLength(1);
  });

  it("moves a MAL id to the show AniList now links it to", async () => {
    const old = await store(media(1, "Old", { idMal: 500 }));
    const current = await store(media(2, "Current", { idMal: 500 }));
    expect(current.malId).toBe(500);
    expect((await getAnimeWithGenresStudios(db, old.id))?.malId).toBeNull();
  });
});

describe("getAnimeWithGenresStudios", () => {
  it("returns null for an unknown id", async () => {
    expect(await getAnimeWithGenresStudios(db, 12345)).toBeNull();
  });
});

describe("getAnime", () => {
  it("fetches and stores on miss, then serves from DB", async () => {
    const { client, calls } = fakeClient([frieren]);
    expect((await getAnime(db, client, frieren.id))?.titleRomaji).toBe("Sousou no Frieren");
    expect((await getAnime(db, client, frieren.id))?.titleRomaji).toBe("Sousou no Frieren");
    expect(calls.getMedia).toBe(1);
  });

  it("returns null when AniList does not know the id", async () => {
    expect(await getAnime(db, fakeClient([]).client, 1)).toBeNull();
  });

  it("returns null when it is not stored and AniList is down", async () => {
    expect(await getAnime(db, fakeClient([], { down: true }).client, 1)).toBeNull();
  });

  it("refreshes an airing show synced over 7 days ago", async () => {
    await storeSyncedDaysAgo(onePiece, 8);
    const { client, calls } = fakeClient([{ ...onePiece, averageScore: 50 }]);
    expect((await getAnime(db, client, onePiece.id))?.averageScore).toBe(50);
    await getAnime(db, client, onePiece.id);
    expect(calls.getMedia).toBe(1);
  });

  it("does not refresh a recently synced airing show or an old finished one", async () => {
    await storeSyncedDaysAgo(onePiece, 6);
    await storeSyncedDaysAgo(frieren, 100);
    const { client, calls } = fakeClient([onePiece, frieren]);
    await getAnime(db, client, onePiece.id);
    await getAnime(db, client, frieren.id);
    expect(calls.getMedia).toBe(0);
  });

  it("returns the stale row when AniList is down", async () => {
    await storeSyncedDaysAgo(onePiece, 8);
    const { client, calls } = fakeClient([], { down: true });
    expect((await getAnime(db, client, onePiece.id))?.titleRomaji).toBe("ONE PIECE");
    expect(calls.getMedia).toBe(1);
  });

  it("returns the stale row when AniList no longer has the show", async () => {
    await storeSyncedDaysAgo(onePiece, 8);
    const row = await getAnime(db, fakeClient([]).client, onePiece.id);
    expect(row?.titleRomaji).toBe("ONE PIECE");
  });
});

describe("searchCatalog", () => {
  it("ignores queries under 2 characters", async () => {
    const { client, calls } = fakeClient([frieren]);
    expect(await searchCatalog(db, client, "  f ")).toEqual([]);
    expect(calls.search).toBe(0);
  });

  it("falls back to AniList when <5 local hits, upserts and merges without duplicates", async () => {
    await store(media(1, "Frieren local"));
    const { client } = fakeClient([frieren, media(1, "Frieren local")]);
    const results = await searchCatalog(db, client, "frieren");
    expect(results.map((a) => a.anilistId)).toEqual([1, frieren.id]);
    expect(await db.select().from(anime)).toHaveLength(2);
  });

  it("stays local with 5 or more hits", async () => {
    for (let id = 1; id <= 5; id++) await store(media(id, `Gundam ${id}`));
    const { client, calls } = fakeClient([]);
    expect(await searchCatalog(db, client, "gundam")).toHaveLength(5);
    expect(calls.search).toBe(0);
  });

  it("leaves out adult shows and still asks AniList when only those match", async () => {
    for (let id = 1; id <= 5; id++) await store(media(id, `Gundam ${id}`, { isAdult: true }));
    await store(media(6, "Gundam 6"));
    const { client, calls } = fakeClient([]);
    const results = await searchCatalog(db, client, "gundam");
    expect(results.map((a) => a.anilistId)).toEqual([6]);
    expect(calls.search).toBe(1);
  });

  it("puts an exact title first, then the best known", async () => {
    await store(media(1, "Gundam obscure", { popularity: 10, averageScore: 99 }));
    await store(media(2, "Gundam famous", { popularity: 9000, averageScore: 60 }));
    await store(media(3, "Gundam unknown", { popularity: null, averageScore: 99 }));
    await store(media(4, "gundam", { popularity: 1 }));
    await store(media(5, "Gundam also famous", { popularity: 9000, averageScore: 70 }));
    const results = await searchCatalog(db, fakeClient([]).client, "Gundam");
    expect(results.map((a) => a.anilistId)).toEqual([4, 5, 2, 1, 3]);
  });

  it("returns at most 20 local hits", async () => {
    for (let id = 1; id <= 21; id++) await store(media(id, `Gundam ${id}`));
    expect(await searchCatalog(db, fakeClient([]).client, "gundam")).toHaveLength(20);
  });

  it("returns local hits when AniList is down", async () => {
    await store(frieren);
    const { client, calls } = fakeClient([], { down: true });
    const results = await searchCatalog(db, client, "frieren");
    expect(results.map((a) => a.anilistId)).toEqual([frieren.id]);
    expect(calls.search).toBe(1);
  });

  it.each(["SOUSOU", "beyond journey", "葬送"])("matches any title: %s", async (query) => {
    await store(frieren);
    const { client } = fakeClient([], { down: true });
    expect(await searchCatalog(db, client, query)).toHaveLength(1);
  });

  it("treats % and _ as plain characters", async () => {
    await store(frieren);
    await store(media(1, "100%_real"));
    const { client } = fakeClient([], { down: true });
    expect(await searchCatalog(db, client, "%%")).toEqual([]);
    expect((await searchCatalog(db, client, "%_")).map((a) => a.anilistId)).toEqual([1]);
  });
});
