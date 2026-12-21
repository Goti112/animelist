import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./client";
import * as schema from "./schema";

/** Starting a Postgres takes seconds, so each test file has one and empties it between tests. */
let shared: Promise<Db> | undefined;

async function createMigratedDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return db as unknown as Db;
}

/**
 * An empty in-memory Postgres with the real migrations applied. Calling it again in the same
 * test file empties and returns the same database.
 */
export async function createTestDb(): Promise<Db> {
  shared ??= createMigratedDb();
  const db = await shared;
  await db.execute(sql`
    DO $$ BEGIN EXECUTE (
      SELECT 'TRUNCATE ' || string_agg(format('%I.%I', schemaname, tablename), ', ')
        || ' RESTART IDENTITY CASCADE'
      FROM pg_tables WHERE schemaname = 'public'
    ); END $$`);
  return db;
}
