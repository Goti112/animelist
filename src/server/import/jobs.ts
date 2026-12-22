import { and, desc, eq, getTableColumns, inArray, lt, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { type ImportErrorCode, importJobs, type SkippedEntry } from "@/db/schema";
import type { ImportedEntry } from "./normalize";

export type { ImportErrorCode, SkippedEntry };
export type ImportJob = Omit<typeof importJobs.$inferSelect, "payload">;
export type ImportSource = ImportJob["source"];

function omit<T extends object, K extends keyof T>(object: T, key: K): Omit<T, K> {
  const copy: Partial<T> = { ...object };
  delete copy[key];
  return copy as Omit<T, K>;
}

/** An active job this long without progress has lost its run. */
const INTERRUPTED_AFTER_MS = 30 * 60 * 1000;

/** Every column but the payload, which can be megabytes. */
const jobColumns = omit(getTableColumns(importJobs), "payload");

const isActive = inArray(importJobs.status, ["pending", "running"]);

/** Changes a job that is still active; one that has ended stays as it ended. */
async function updateActive(db: Db, jobId: string, set: PgUpdateSetSource<typeof importJobs>) {
  await db
    .update(importJobs)
    .set({ ...set, updatedAt: sql`now()` })
    .where(and(eq(importJobs.id, jobId), isActive));
}

const ended = (status: "done" | "error", errorCode: ImportErrorCode | null) => ({
  status,
  errorCode,
  payload: null,
  finishedAt: sql`now()`,
});

const ownActive = (userId: string) => and(eq(importJobs.userId, userId), isActive);

/** Ends the user's active job if its run died: nothing else would. */
async function endInterrupted(db: Db, userId: string) {
  const deadline = new Date(Date.now() - INTERRUPTED_AFTER_MS);
  await db
    .update(importJobs)
    .set(ended("error", "interrupted"))
    .where(and(ownActive(userId), lt(importJobs.updatedAt, deadline)));
}

export async function createImportJob(
  db: Db,
  userId: string,
  input: { source: ImportSource; externalUsername?: string; payload?: ImportedEntry[] },
): Promise<
  { ok: true; job: ImportJob } | { ok: false; reason: "already_running"; job: ImportJob }
> {
  for (;;) {
    await endInterrupted(db, userId);
    // The partial unique index settles simultaneous requests.
    const [job] = await db
      .insert(importJobs)
      .values({ userId, ...input })
      .onConflictDoNothing()
      .returning(jobColumns);
    if (job) return { ok: true, job };

    const [active] = await db.select(jobColumns).from(importJobs).where(ownActive(userId));
    if (active) return { ok: false, reason: "already_running", job: active };
    // It ended between the two statements: the slot is free now.
  }
}

export async function getLatestImport(db: Db, userId: string): Promise<ImportJob | null> {
  await endInterrupted(db, userId);
  const [job] = await db
    .select(jobColumns)
    .from(importJobs)
    .where(eq(importJobs.userId, userId))
    .orderBy(desc(importJobs.createdAt))
    .limit(1);
  return job ?? null;
}

export type ImportInput = Pick<ImportJob, "userId" | "source" | "externalUsername">;

export async function getImportInput(db: Db, jobId: string): Promise<ImportInput | null> {
  const { userId, source, externalUsername } = importJobs;
  const [job] = await db
    .select({ userId, source, externalUsername })
    .from(importJobs)
    .where(eq(importJobs.id, jobId));
  return job ?? null;
}

export async function getImportPayload(db: Db, jobId: string): Promise<ImportedEntry[]> {
  const [job] = await db
    .select({ payload: importJobs.payload })
    .from(importJobs)
    .where(eq(importJobs.id, jobId));
  return job?.payload ?? [];
}

/**
 * How many entries an active job has gone through, or null if it has ended. Inside a
 * transaction, nobody else changes the job until it is over.
 */
export async function lockProgress(db: Db, jobId: string): Promise<number | null> {
  const [job] = await db
    .select({ processed: importJobs.processed })
    .from(importJobs)
    .where(and(eq(importJobs.id, jobId), isActive))
    .for("update");
  return job?.processed ?? null;
}

export const markRunning = (db: Db, jobId: string, runId: string) =>
  updateActive(db, jobId, { status: "running", runId });

export const setTotal = (db: Db, jobId: string, total: number) =>
  updateActive(db, jobId, { total });

export const recordProgress = (
  db: Db,
  jobId: string,
  delta: {
    processed: number;
    added: number;
    updated: number;
    unchanged: number;
    skipped: SkippedEntry[];
  },
) =>
  updateActive(db, jobId, {
    processed: sql`${importJobs.processed} + ${delta.processed}`,
    added: sql`${importJobs.added} + ${delta.added}`,
    updated: sql`${importJobs.updated} + ${delta.updated}`,
    unchanged: sql`${importJobs.unchanged} + ${delta.unchanged}`,
    skipped: sql`${importJobs.skipped} || ${JSON.stringify(delta.skipped)}::jsonb`,
  });

export const finishImport = (db: Db, jobId: string) =>
  updateActive(db, jobId, ended("done", null));

export const failImport = (db: Db, jobId: string, code: ImportErrorCode) =>
  updateActive(db, jobId, ended("error", code));
