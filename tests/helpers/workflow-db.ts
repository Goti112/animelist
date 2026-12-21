import type { Db } from "@/db/client";
import { createRealTestDb } from "./real-postgres";

/** Workflow integration tests need a real Postgres: the steps connect to it on their own. */
export const serverUrl = process.env.TEST_DATABASE_URL;

/**
 * A throwaway database that workflow steps use too, with AniList and MyAnimeList served from
 * fixtures. Call it before the first `start`: the steps connect once per test file.
 */
export async function openWorkflowDb(): Promise<{ db: Db; drop: () => Promise<void> }> {
  const { db, url, drop } = await createRealTestDb(serverUrl!);
  process.env.DATABASE_URL = url;
  process.env.ANILIST_MOCK = "1";
  process.env.MAL_MOCK = "1";
  return { db, drop };
}
