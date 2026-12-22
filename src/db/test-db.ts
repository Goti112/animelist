import { openAsBlob } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import type { Db } from "./client";
import * as schema from "./schema";

/** Each test file has one database, emptied between tests. */
let shared: Promise<Db> | undefined;

/** Loads the migrated database made by `tests/global-setup.ts`. */
async function loadSnapshot(): Promise<Db> {
  const path = process.env.TEST_DB_SNAPSHOT;
  if (!path) throw new Error("TEST_DB_SNAPSHOT is not set: run the tests with vitest.config.ts");
  const client = new PGlite({ loadDataDir: await openAsBlob(path), extensions: { pg_trgm } });
  return drizzle(client, { schema }) as unknown as Db;
}

/**
 * An empty in-memory Postgres with the real migrations applied. Calling it again in the same
 * test file empties and returns the same database.
 */
export async function createTestDb(): Promise<Db> {
  shared ??= loadSnapshot();
  const db = await shared;
  await db.execute(sql`
    DO $$ BEGIN EXECUTE (
      SELECT 'TRUNCATE ' || string_agg(format('%I.%I', schemaname, tablename), ', ')
        || ' RESTART IDENTITY CASCADE'
      FROM pg_tables WHERE schemaname = 'public'
    ); END $$`);
  return db;
}
