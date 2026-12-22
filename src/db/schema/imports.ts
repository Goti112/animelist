import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ImportedEntry } from "@/server/import/normalize";
import { user } from "./auth";

export const importSource = pgEnum("import_source", ["mal", "mal_xml", "anilist"]);
export const importStatus = pgEnum("import_status", ["pending", "running", "done", "error"]);

export interface SkippedEntry {
  /** The entry's id at its source, such as `mal:21`. */
  ref: string;
  title: string;
  reason: "not_on_anilist" | "failed";
}

export type ImportErrorCode =
  | "user_not_found"
  | "list_private"
  | "source_unavailable"
  | "source_rejected"
  | "interrupted"
  | "unexpected";

export const importJobs = pgTable(
  "import_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: importSource("source").notNull(),
    status: importStatus("status").notNull().default("pending"),
    externalUsername: text("external_username"),
    /** Entries read from an uploaded export; cleared when the job ends. */
    payload: jsonb("payload").$type<ImportedEntry[]>(),
    runId: text("run_id"),
    /** Null until known. */
    total: integer("total"),
    processed: integer("processed").notNull().default(0),
    added: integer("added").notNull().default(0),
    updated: integer("updated").notNull().default(0),
    unchanged: integer("unchanged").notNull().default(0),
    skipped: jsonb("skipped").$type<SkippedEntry[]>().notNull().default([]),
    errorCode: text("error_code").$type<ImportErrorCode>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("import_jobs_one_active_per_user")
      .on(t.userId)
      .where(sql`${t.status} IN ('pending', 'running')`),
    index("import_jobs_user_created_idx").on(t.userId, t.createdAt),
  ],
);
