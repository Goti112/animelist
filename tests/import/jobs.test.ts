import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { importJobs } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import {
  createImportJob,
  failImport,
  finishImport,
  getImportPayload,
  getLatestImport,
  markRunning,
  recordProgress,
  setTotal,
} from "@/server/import/jobs";
import type { ImportedEntry } from "@/server/import/normalize";
import { addUser } from "../helpers/seed";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await addUser(db, "a");
  await addUser(db, "b");
});

const entry: ImportedEntry = {
  malId: 1,
  anilistId: null,
  title: "Show",
  status: "watching",
  progress: 3,
  scoreX10: null,
  startedAt: null,
  finishedAt: null,
};

async function newJob(userId = "a", payload?: ImportedEntry[]) {
  const result = await createImportJob(db, userId, { source: "mal_xml", payload });
  if (!result.ok) throw new Error("expected a new job");
  return result.job;
}

const rowOf = async (id: string) =>
  (await db.select().from(importJobs).where(eq(importJobs.id, id)))[0];

describe("import jobs", () => {
  it("allows one active import per user", async () => {
    const first = await createImportJob(db, "a", { source: "anilist", externalUsername: "x" });
    expect(first).toMatchObject({
      ok: true,
      job: { source: "anilist", externalUsername: "x", status: "pending", total: null },
    });
    expect(await createImportJob(db, "a", { source: "mal" })).toEqual({
      ok: false,
      reason: "already_running",
      job: first.job,
    });
    expect((await createImportJob(db, "b", { source: "mal" })).ok).toBe(true);
  });

  it("creates only one job when two requests arrive together", async () => {
    const results = await Promise.all([
      createImportJob(db, "a", { source: "mal" }),
      createImportJob(db, "a", { source: "mal" }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("interrupts a job idle for over 30 minutes", async () => {
    const old = await newJob("a", [entry]);
    const idleFor = (minutes: number) =>
      db
        .update(importJobs)
        .set({ updatedAt: new Date(Date.now() - minutes * 60_000) })
        .where(eq(importJobs.id, old.id));

    await idleFor(29);
    expect((await createImportJob(db, "a", { source: "mal" })).ok).toBe(false);
    await idleFor(31);
    expect((await createImportJob(db, "a", { source: "mal" })).ok).toBe(true);
    expect(await rowOf(old.id)).toMatchObject({
      status: "error",
      errorCode: "interrupted",
      payload: null,
    });
  });

  it("reports a job idle for over 30 minutes as interrupted", async () => {
    const { id } = await newJob();
    await db
      .update(importJobs)
      .set({ updatedAt: new Date(Date.now() - 31 * 60_000) })
      .where(eq(importJobs.id, id));
    expect(await getLatestImport(db, "a")).toMatchObject({
      id,
      status: "error",
      errorCode: "interrupted",
    });
  });

  it("adds up progress", async () => {
    const { id } = await newJob();
    await markRunning(db, id, "run-1");
    await setTotal(db, id, 5);
    const skipped = (ref: string) => ({ ref, title: ref, reason: "not_on_anilist" as const });
    await recordProgress(db, id, {
      processed: 3,
      added: 1,
      updated: 1,
      unchanged: 0,
      skipped: [skipped("mal:1")],
    });
    await recordProgress(db, id, {
      processed: 2,
      added: 0,
      updated: 0,
      unchanged: 1,
      skipped: [skipped("mal:2")],
    });
    expect(await getLatestImport(db, "a")).toMatchObject({
      status: "running",
      runId: "run-1",
      total: 5,
      processed: 5,
      added: 1,
      updated: 1,
      unchanged: 1,
      skipped: [skipped("mal:1"), skipped("mal:2")],
    });
  });

  it.each([
    ["done", null, (id: string) => finishImport(db, id)],
    ["error", "list_private", (id: string) => failImport(db, id, "list_private")],
  ] as const)("ending as %s clears the payload and frees the slot", async (status, code, end) => {
    const { id } = await newJob("a", [entry]);
    expect(await getImportPayload(db, id)).toEqual([entry]);
    await end(id);
    const row = await rowOf(id);
    expect(row).toMatchObject({ status, errorCode: code, payload: null });
    expect(row.finishedAt).toBeInstanceOf(Date);
    expect(await getImportPayload(db, id)).toEqual([]);
    expect((await createImportJob(db, "a", { source: "mal" })).ok).toBe(true);
  });

  it("never reopens a job that has ended", async () => {
    const { id } = await newJob();
    await finishImport(db, id);
    await markRunning(db, id, "late");
    await failImport(db, id, "unexpected");
    expect(await rowOf(id)).toMatchObject({ status: "done", errorCode: null });
  });

  it("returns the newest job without its payload", async () => {
    expect(await getLatestImport(db, "a")).toBeNull();
    await finishImport(db, (await newJob()).id);
    const newest = await newJob("a", [entry]);
    await newJob("b");
    const latest = await getLatestImport(db, "a");
    expect(latest?.id).toBe(newest.id);
    expect(latest).not.toHaveProperty("payload");
  });
});
