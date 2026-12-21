import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./client";
import * as schema from "./schema";

/** Creating a Postgres from scratch takes seconds, so it is done once and then copied. */
let migrated: Promise<File | Blob> | undefined;

async function createMigratedSnapshot() {
  const client = new PGlite();
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  const snapshot = await client.dumpDataDir("none");
  await client.close();
  return snapshot;
}

/** Fresh in-memory Postgres with the real migrations applied. */
export async function createTestDb(): Promise<Db> {
  migrated ??= createMigratedSnapshot();
  const client = new PGlite({ loadDataDir: await migrated });
  return drizzle(client, { schema }) as unknown as Db;
}
