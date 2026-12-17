import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import * as schema from "./schema";

/** Satisfied by the Neon, node-postgres and PGlite Drizzle instances. */
export type Db = NeonDatabase<typeof schema>;

let instance: Db | undefined;

function connect(url: string): Db {
  // Neon needs its websocket driver on serverless; local dev and CI use plain Postgres.
  if (new URL(url).hostname.endsWith(".neon.tech")) {
    return drizzleNeon(new NeonPool({ connectionString: url }), { schema });
  }
  return drizzlePg(new PgPool({ connectionString: url }), { schema }) as unknown as Db;
}

/** Seam for services and server actions; tests swap it with `setDb`. */
export function getDb(): Db {
  instance ??= connect(process.env.DATABASE_URL ?? "");
  return instance;
}

export function setDb(db: Db | undefined) {
  instance = db;
}
