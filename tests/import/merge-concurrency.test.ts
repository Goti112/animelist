import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { mergeImportedEntry } from "@/server/import/merge";
import { addToList, getEntriesFor, incrementProgress, setProgress } from "@/server/list/service";
import { createRealTestDb } from "../helpers/real-postgres";
import { addAnime, addUser } from "../helpers/seed";

const serverUrl = process.env.TEST_DATABASE_URL;

// Needs several real connections, which the in-memory database cannot offer.
describe.skipIf(!serverUrl)("merging while the user taps +1", () => {
  let db: Db;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ db, drop } = await createRealTestDb(serverUrl!));
    await addUser(db, "a");
  });

  afterAll(() => drop?.());

  it("loses neither change", async () => {
    for (let i = 0; i < 20; i++) {
      const id = await addAnime(db, 24);
      await addToList(db, "a", id, "watching");
      await setProgress(db, "a", id, 10);
      await Promise.all([
        incrementProgress(db, "a", id),
        mergeImportedEntry(
          db,
          "a",
          { id, episodes: 24 },
          {
            malId: 1,
            anilistId: null,
            title: "Show",
            status: "watching",
            progress: 11,
            scoreX10: 80,
            startedAt: null,
            finishedAt: null,
          },
        ),
      ]);
      const entry = (await getEntriesFor(db, "a", [id])).get(id)!;
      expect([11, 12]).toContain(entry.progress);
      expect(entry.scoreX10).toBe(80);
    }
  });
});
