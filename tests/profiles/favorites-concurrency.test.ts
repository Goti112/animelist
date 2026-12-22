import { and, asc, eq, isNotNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { listEntries } from "@/db/schema";
import { addToList } from "@/server/list/service";
import { setFavorites } from "@/server/profiles/favorites";
import { createRealTestDb } from "../helpers/real-postgres";
import { addAnime, addUser } from "../helpers/seed";

const serverUrl = process.env.TEST_DATABASE_URL;

// Needs several real connections, which the in-memory database cannot offer.
describe.skipIf(!serverUrl)("setFavorites over concurrent connections", () => {
  let db: Db;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ db, drop } = await createRealTestDb(serverUrl!));
    await addUser(db, "a");
  });

  afterAll(() => drop?.());

  it("ends with exactly one of the saved lists", async () => {
    const shows: number[] = [];
    for (let i = 0; i < 10; i++) {
      shows.push(await addAnime(db, 12));
      await addToList(db, "a", shows[i]);
    }
    // Many rounds: a single one can come out right by luck.
    for (let round = 0; round < 20; round++) {
      const orders = [0, 3, 7, 5].map((shift) =>
        [...shows.slice(shift), ...shows.slice(0, shift)].slice(0, 10 - ((round + shift) % 4)),
      );
      await Promise.all(orders.map((ids) => setFavorites(db, "a", ids)));
      const rows = await db
        .select({ animeId: listEntries.animeId })
        .from(listEntries)
        .where(and(eq(listEntries.userId, "a"), isNotNull(listEntries.favoritePosition)))
        .orderBy(asc(listEntries.favoritePosition));
      expect(orders).toContainEqual(rows.map((row) => row.animeId));
    }
  });
});
