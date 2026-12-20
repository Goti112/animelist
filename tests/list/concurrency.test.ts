import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { addToList, getUserList, incrementProgress, setProgress } from "@/server/list/service";
import { createRealTestDb } from "../helpers/real-postgres";
import { addAnime, addUser } from "../helpers/seed";

const serverUrl = process.env.TEST_DATABASE_URL;

// Needs several real connections, which the in-memory database cannot offer.
describe.skipIf(!serverUrl)("incrementProgress over concurrent connections", () => {
  let db: Db;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ db, drop } = await createRealTestDb(serverUrl!));
    await addUser(db, "a");
  });

  afterAll(() => drop?.());

  const tap = (animeId: number, times: number) =>
    Promise.all(Array.from({ length: times }, () => incrementProgress(db, "a", animeId)));

  const progressOf = async (animeId: number) =>
    (await getUserList(db, "a")).find((e) => e.animeId === animeId);

  it("counts every tap", async () => {
    const animeId = await addAnime(db, null);
    await addToList(db, "a", animeId);
    await tap(animeId, 20);
    expect(await progressOf(animeId)).toMatchObject({ progress: 20, status: "watching" });
  });

  it("counts every tap when none of them finds an entry", async () => {
    const animeId = await addAnime(db, null);
    await tap(animeId, 10);
    expect((await progressOf(animeId))?.progress).toBe(10);
  });

  it("never goes past the last episode", async () => {
    const animeId = await addAnime(db, 12);
    await addToList(db, "a", animeId, "watching");
    await setProgress(db, "a", animeId, 11);
    await tap(animeId, 5);
    expect(await progressOf(animeId)).toMatchObject({ progress: 12, status: "completed" });
  });
});
