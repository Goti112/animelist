import { sql } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/test-db";

let db: Db;

beforeAll(async () => {
  db = await createTestDb();
  // With so few rows Postgres would rather read them all: this leaves that as its last resort.
  await db.execute(sql`set enable_seqscan = off`);
});

// Without these, each visit reads the whole catalog or everyone's lists.
it.each([
  ["a title search", "anime_titles_idx", sql`select id from anime where title_romaji ilike '%love%' or title_english ilike '%love%' or title_native ilike '%love%'`],
  ["the shows of a genre", "anime_genres_genre_idx", sql`select anime_id from anime_genres where genre_id = 1`],
  ["everyone's scores for a show", "list_entries_anime_idx", sql`select score_x10 from list_entries where anime_id = 1`],
])("%s uses an index", async (_, index, query) => {
  const plan = await db.execute(sql`explain ${query}`);
  expect(JSON.stringify(plan.rows)).toContain(index);
});
