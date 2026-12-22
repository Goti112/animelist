import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { animeGenres, genres, listEntries, profiles } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { getYearPage } from "@/server/profiles/year";
import { addAnime, addUser } from "../helpers/seed";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await addUser(db, "a");
  await db.insert(profiles).values({ userId: "a", username: "ana" }).onConflictDoNothing();
});

async function finish(
  finishedAt: string | null,
  entry: Partial<typeof listEntries.$inferInsert> = {},
  isAdult = false,
) {
  const animeId = await addAnime(db, null, { durationMin: 20, isAdult });
  await db
    .insert(listEntries)
    .values({ userId: "a", animeId, status: "completed", progress: 12, finishedAt, ...entry });
  return animeId;
}

const NOW = new Date("2027-06-01T12:00:00Z");

async function year(year: number, viewerId: string | null = "a", now = NOW) {
  const page = await getYearPage(db, { username: "ana", viewerId, year, now });
  if (page?.kind !== "visible") throw new Error(`not visible: ${page?.kind}`);
  return page;
}

describe("getYearPage", () => {
  it("counts what was finished from the first to the last day of the year", async () => {
    await finish("2025-12-31");
    await finish("2026-01-01");
    await finish("2026-03-10", { progress: 24 });
    await finish("2026-12-31");
    await finish("2027-01-01");
    await finish(null);
    expect(await year(2026)).toMatchObject({
      finished: 3,
      episodes: 48,
      minutes: 960,
      averageX10: null,
      months: [1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
      years: [2027, 2026, 2025],
    });
  });

  it("ignores mistyped years, but not a new one that has begun further east", async () => {
    await finish("0208-01-01");
    await finish("1850-01-01");
    await finish("2027-01-01");
    await finish("2062-01-01");
    expect((await year(2062)).finished).toBe(0);
    expect((await year(2027)).years).toEqual([2027]);
    expect((await year(2027, "a", new Date("2026-12-31T09:00:00Z"))).years).toEqual([]);
    expect((await year(2027, "a", new Date("2026-12-31T11:00:00Z"))).years).toEqual([2027]);
  });

  it("tells the owner alone that visitors do not see their adult shows", async () => {
    await finish("2026-02-01", {}, true);
    expect(await year(2026)).toMatchObject({ hasAdult: true, isPublic: true });
    expect((await year(2026, null)).hasAdult).toBe(false);
  });

  it("leaves out a show that is no longer completed", async () => {
    await finish("2026-02-01", { status: "watching" });
    expect(await year(2026)).toMatchObject({ finished: 0, years: [] });
  });

  it("gives the best rated, highest first, and the genres", async () => {
    const seven = await finish("2026-02-01", { scoreX10: 70 });
    const nine = await finish("2026-05-01", { scoreX10: 90 });
    await finish("2026-06-01");
    const [drama] = await db.insert(genres).values({ name: "Drama" }).returning();
    await db.insert(animeGenres).values({ animeId: nine, genreId: drama.id });
    const page = await year(2026);
    expect(page.best.map((show) => show.animeId)).toEqual([nine, seven]);
    expect(page.averageX10).toBe(80);
    expect(page.genres).toEqual([{ name: "Drama", count: 1 }]);
  });

  it("shows visitors no adult shows, nor counts them", async () => {
    await finish("2026-02-01", { scoreX10: 90 }, true);
    expect((await year(2026)).finished).toBe(1);
    expect(await year(2026, null)).toMatchObject({ finished: 0, best: [], years: [] });
  });

  it("keeps a private profile private, except to its owner", async () => {
    await db.update(profiles).set({ isPublic: false });
    await finish("2026-02-01");
    expect(await getYearPage(db, { username: "ana", viewerId: null, year: 2026 })).toEqual({
      kind: "private",
      username: "ana",
    });
    expect((await year(2026)).finished).toBe(1);
  });

  it("is null for nobody", async () => {
    expect(await getYearPage(db, { username: "nobody", viewerId: null, year: 2026 })).toBeNull();
  });
});
