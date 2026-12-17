import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

/** Satisfied by both the Neon (prod) and PGlite (tests) Drizzle instances. */
export type Db = NeonDatabase<typeof schema>;

let instance: Db | undefined;

/** Seam for services and server actions; tests swap it with `setDb`. */
export function getDb(): Db {
  instance ??= drizzle(new Pool({ connectionString: process.env.DATABASE_URL }), { schema });
  return instance;
}

export function setDb(db: Db | undefined) {
  instance = db;
}
