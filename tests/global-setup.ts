import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

/**
 * Creating a Postgres takes seconds of CPU, too much for every test file to do at once: it is
 * created and migrated here, and `createTestDb` loads a copy.
 */
export default async function setup() {
  const client = new PGlite({ extensions: { pg_trgm } });
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  const snapshot = await client.dumpDataDir("none");
  await client.close();

  const dir = await mkdtemp(join(tmpdir(), "animelist-test-"));
  process.env.TEST_DB_SNAPSHOT = join(dir, "db.tar");
  await writeFile(process.env.TEST_DB_SNAPSHOT, await snapshot.bytes());
  return () => rm(dir, { recursive: true });
}
