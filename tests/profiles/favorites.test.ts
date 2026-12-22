import { and, asc, eq, isNotNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { listEntries } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { addToList, removeFromList } from "@/server/list/service";
import { InvalidFavoritesError, setFavorites } from "@/server/profiles/favorites";
import { addAnime, addUser } from "../helpers/seed";

let db: Db;
let shows: number[];

beforeEach(async () => {
  db = await createTestDb();
  await addUser(db, "a");
  await addUser(db, "b");
  shows = [];
  for (let i = 0; i < 11; i++) shows.push(await addAnime(db, 12));
  for (const id of shows) await addToList(db, "a", id);
});

const favorites = async (userId = "a") => {
  const rows = await db
    .select({ animeId: listEntries.animeId })
    .from(listEntries)
    .where(and(eq(listEntries.userId, userId), isNotNull(listEntries.favoritePosition)))
    .orderBy(asc(listEntries.favoritePosition));
  return rows.map((row) => row.animeId);
};

describe("setFavorites", () => {
  it("keeps the given order, and saving again replaces the list", async () => {
    const [x, y, z] = shows;
    await setFavorites(db, "a", [z, x]);
    expect(await favorites()).toEqual([z, x]);
    await setFavorites(db, "a", [x, y, z]);
    expect(await favorites()).toEqual([x, y, z]);
    await setFavorites(db, "a", []);
    expect(await favorites()).toEqual([]);
  });

  it("takes 10 and rejects 11", async () => {
    await setFavorites(db, "a", shows.slice(0, 10));
    await expect(setFavorites(db, "a", shows)).rejects.toThrow(InvalidFavoritesError);
    expect(await favorites()).toEqual(shows.slice(0, 10));
  });

  it("rejects repeats and shows that are not on the user's list, changing nothing", async () => {
    const onlyOnB = await addAnime(db, 12);
    await addToList(db, "b", onlyOnB);
    await setFavorites(db, "a", [shows[0]]);
    for (const ids of [[shows[1], shows[1]], [shows[1], onlyOnB], [shows[1], 999_999]]) {
      await expect(setFavorites(db, "a", ids)).rejects.toThrow(InvalidFavoritesError);
    }
    expect(await favorites()).toEqual([shows[0]]);
    expect(await favorites("b")).toEqual([]);
  });

  it("leaves other users and the date of the last update alone", async () => {
    await addToList(db, "b", shows[0]);
    await setFavorites(db, "b", [shows[0]]);
    const before = await db.select().from(listEntries).where(eq(listEntries.userId, "a"));
    await setFavorites(db, "a", [shows[1]]);
    const after = await db.select().from(listEntries).where(eq(listEntries.userId, "a"));
    const dates = (rows: typeof before) => new Map(rows.map((r) => [r.id, r.updatedAt.getTime()]));
    expect(dates(after)).toEqual(dates(before));
    expect(await favorites("b")).toEqual([shows[0]]);
  });

  it("drops a show that leaves the list, making room for another", async () => {
    await setFavorites(db, "a", shows.slice(0, 10));
    await removeFromList(db, "a", shows[4]);
    const left = shows.slice(0, 10).filter((id) => id !== shows[4]);
    expect(await favorites()).toEqual(left);
    await setFavorites(db, "a", [...left, shows[10]]);
    expect(await favorites()).toEqual([...left, shows[10]]);
  });

  it("is backed by the database: no 11th position", async () => {
    await expect(
      db.update(listEntries).set({ favoritePosition: 11 }).where(eq(listEntries.animeId, shows[0])),
    ).rejects.toThrow();
  });
});
