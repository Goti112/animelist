import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool as PgPool, type PoolClient } from "pg";
import * as schema from "./schema";

/** Satisfied by the Neon, node-postgres and PGlite Drizzle instances. */
export type Db = NeonDatabase<typeof schema>;

let instance: Db | undefined;

const CONNECT_TRIES = 3;
const MAX_IDLE_MS = 10_000;

/**
 * Gives a client back to its pool as soon as its connection is lost. The pool stops listening
 * to those it hands out: the loss would crash the process, and Drizzle never gives back one
 * lost on `begin`.
 */
function giveBackIfLost(client: PoolClient) {
  const release = client.release;
  let released = false;
  const lost = () => client.release(true);
  client.release = (destroy) => {
    if (released) return;
    released = true;
    release(destroy);
    client.removeListener("error", lost);
  };
  client.on("error", lost);
}

/**
 * Hands out only connections likely to work: tries again when one cannot be opened, and
 * replaces those left idle for long. Vercel puts the server to sleep between visits, when
 * the pool's timer that closes them stops too, and they are dead by the time it wakes up.
 * Safe for any query, since none has been sent by then; one that fails later is never repeated.
 */
export function keepConnected(pool: PgPool | NeonPool, waitMs = 100) {
  type Done = (error: unknown, client?: PoolClient, release?: PoolClient["release"]) => void;
  const idleSince = new WeakMap<object, number>();
  (pool as PgPool).on("release", (_error, client) => idleSince.set(client, Date.now()));

  const open = pool.connect.bind(pool) as unknown as (done: Done) => void;
  const attempt = (done: Done, tries: number) =>
    open((error, client, release) => {
      if (error && tries < CONNECT_TRIES) {
        setTimeout(attempt, waitMs * tries, done, tries + 1);
      } else if (client && Date.now() - (idleSince.get(client) ?? Infinity) > MAX_IDLE_MS) {
        client.release(true);
        attempt(done, tries);
      } else {
        if (client) giveBackIfLost(client);
        done(error, client, client?.release ?? release);
      }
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
    keepConnected(pool);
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
