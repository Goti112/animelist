import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { animeGenres, animeStudios, genres, listEntries, studios } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { getProfileStats } from "@/server/profiles/stats";
import { addAnime, addUser } from "../helpers/seed";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await addUser(db, "a");
  await addUser(db, "b");
});

type Entry = Partial<typeof listEntries.$inferInsert>;

async function addEntry(entry: Entry, show: { duration?: number | null; adult?: boolean } = {}) {
  const animeId = await addAnime(db, null, {
    durationMin: show.duration ?? null,
    isAdult: show.adult ?? false,
  });
  await db.insert(listEntries).values({ userId: "a", animeId, status: "completed", ...entry });
  return animeId;
}

async function tag(animeId: number, genreNames: string[], studioNames: string[] = []) {
  for (const name of genreNames) {
    const [g] = await db
      .insert(genres)
      .values({ name })
      .onConflictDoUpdate({ target: genres.name, set: { name } })
      .returning();
    await db.insert(animeGenres).values({ animeId, genreId: g.id });
  }
  for (const name of studioNames) {
    const anilistId = name.charCodeAt(0);
    const [s] = await db
      .insert(studios)
      .values({ name, anilistId })
      .onConflictDoUpdate({ target: studios.anilistId, set: { name } })
      .returning();
    await db.insert(animeStudios).values({ animeId, studioId: s.id });
  }
}

const stats = (includeAdult = true) => getProfileStats(db, "a", { includeAdult });
const given = (s: Awaited<ReturnType<typeof stats>>) => s.scores.filter((step) => step.count);

describe("getProfileStats", () => {
  it("is all zeros for an empty list", async () => {
    const empty = await stats();
    expect(empty).toMatchObject({
      byStatus: { watching: 0, completed: 0, planning: 0, paused: 0, dropped: 0 },
      episodes: 0,
      minutes: 0,
      averageX10: null,
      genres: [],
      studios: [],
    });
    expect(empty.scores).toHaveLength(19);
    expect(empty.scores[0]).toEqual({ scoreX10: 10, count: 0 });
    expect(empty.scores[18]).toEqual({ scoreX10: 100, count: 0 });
  });

  it("adds up shows, episodes and time; unknown durations add no time", async () => {
    await addEntry({ status: "completed", progress: 12 }, { duration: 24 });
    await addEntry({ status: "dropped", progress: 3 }, { duration: 10 });
    await addEntry({ status: "watching", progress: 5 });
    await addEntry({ status: "watching", progress: 0 }, { duration: 24 });
    expect(await stats()).toMatchObject({
      byStatus: { watching: 2, completed: 1, planning: 0, paused: 0, dropped: 1 },
      episodes: 20,
      minutes: 12 * 24 + 3 * 10,
    });
  });

  it("does not overflow with the largest progress allowed", async () => {
    for (let i = 0; i < 3; i++) await addEntry({ progress: 100_000 }, { duration: 30_000 });
    expect((await stats()).minutes).toBe(9_000_000_000);
  });

  it("averages the scores given, to one decimal, and counts each", async () => {
    await addEntry({ scoreX10: 75 });
    await addEntry({ scoreX10: 80 });
    await addEntry({ scoreX10: 80 });
    await addEntry({});
    const result = await stats();
    expect(result.averageX10).toBe(78);
    expect(given(result)).toEqual([
      { scoreX10: 75, count: 1 },
      { scoreX10: 80, count: 2 },
    ]);
  });

  it("ranks 5 genres and studios by shows, ties by name, without planned shows", async () => {
    await tag(await addEntry({}), ["Drama", "Action"], ["Z", "M"]);
    await tag(await addEntry({ status: "dropped" }), ["Drama", "Comedy", "Sports", "Music"], ["Z"]);
    await tag(await addEntry({ status: "planning" }), ["Romance", "Action"], ["M"]);
    await tag(await addEntry({}), ["Zombies"]);
    const result = await stats();
    expect(result.genres).toEqual([
      { name: "Drama", count: 2 },
      { name: "Action", count: 1 },
      { name: "Comedy", count: 1 },
      { name: "Music", count: 1 },
      { name: "Sports", count: 1 },
    ]);
    expect(result.studios).toEqual([
      { name: "Z", count: 2 },
      { name: "M", count: 1 },
    ]);
  });

  it("can leave adult shows out of every number", async () => {
    await tag(await addEntry({ progress: 1, scoreX10: 90 }, { duration: 20 }), ["Drama"], ["M"]);
    const clean = await stats();
    const adult = await addEntry({ progress: 2, scoreX10: 10 }, { duration: 30, adult: true });
    await tag(adult, ["Hentai", "Drama"], ["X", "M"]);
    expect(await stats(false)).toEqual(clean);
    expect((await stats(true)).episodes).toBe(3);
  });

  it("ignores other users", async () => {
    const before = await stats();
    await tag(await addEntry({ userId: "b", progress: 4, scoreX10: 90 }), ["Drama"], ["M"]);
    expect(await stats()).toEqual(before);
  });
});
