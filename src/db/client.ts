import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import * as schema from "./schema";

/** Satisfied by the Neon, node-postgres and PGlite Drizzle instances. */
export type Db = NeonDatabase<typeof schema>;

let instance: Db | undefined;

const CONNECT_TRIES = 3;

/**
 * Tries again when a connection cannot be opened, as Neon's now and then cannot. Safe for any
 * query, since none has been sent by then; one that fails later is never repeated.
 */
export function retryConnecting(pool: PgPool | NeonPool, waitMs = 100) {
  type Done = (error: unknown, ...rest: unknown[]) => void;
  const open = pool.connect.bind(pool) as (done: Done) => void;
  const attempt = (done: Done, tries: number) =>
    open((error, ...rest) => {
      if (error && tries < CONNECT_TRIES) setTimeout(attempt, waitMs * tries, done, tries + 1);
      else done(error, ...rest);
    });
  // Queries on the pool come through here too, with a callback.
  const connect = (done?: Done) =>
    done
      ? attempt(done, 1)
      : new Promise((resolve, reject) =>
          attempt((error, client) => (error ? reject(error) : resolve(client)), 1),
        );
  Object.assign(pool, { connect });
}

function connect(url: string): Db {
  // Without a listener, losing an idle connection would crash the process.
  const onError = (error: Error) => console.error("Idle database connection lost", error);
  // Neon needs its websocket driver on serverless; local dev and CI use plain Postgres.
  if (new URL(url).hostname.endsWith(".neon.tech")) {
    const pool = new NeonPool({ connectionString: url });
    pool.on("error", onError);
    retryConnecting(pool);
    return drizzleNeon(pool, { schema });
  }
  const pool = new PgPool({ connectionString: url });
  pool.on("error", onError);
  return drizzlePg(pool, { schema }) as unknown as Db;
}

/** Seam for services and server actions; tests swap it with `setDb`. */
export function getDb(): Db {
  instance ??= connect(process.env.DATABASE_URL ?? "");
  return instance;
}

export function setDb(db: Db | undefined) {
  instance = db;
}
