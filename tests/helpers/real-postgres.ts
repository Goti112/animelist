import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, Pool } from "pg";
import type { Db } from "@/db/client";
import * as schema from "@/db/schema";

/**
 * A throwaway database on the server at `serverUrl`, for tests that need truly concurrent
 * connections (PGlite runs one query at a time). Existing databases are left alone.
 */
export async function createRealTestDb(serverUrl: string) {
  const name = `animelist_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: serverUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);

  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const pool = new Pool({ connectionString: url.href, max: 10 });
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });

  return {
    db: db as unknown as Db,
    url: url.href,
    async drop() {
      await pool.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}
