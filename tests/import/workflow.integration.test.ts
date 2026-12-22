import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { start } from "workflow/api";
import type { Db } from "@/db/client";
import { anime, importJobs, listEntries, user } from "@/db/schema";
import { mapMedia } from "@/server/anilist/map";
import { upsertAnime } from "@/server/catalog/service";
import { createImportJob, getLatestImport, type ImportSource } from "@/server/import/jobs";
import { type ImportedEntry, parseMalExport } from "@/server/import/normalize";
import { addToList, getUserList, setProgress } from "@/server/list/service";
import { importWorkflow } from "@/workflows/import";
import onePiece from "../anilist/fixtures/one-piece.json";
import { addUser } from "../helpers/seed";
import { openWorkflowDb, serverUrl } from "../helpers/workflow-db";

describe.skipIf(!serverUrl)("importWorkflow", () => {
  let db: Db;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ db, drop } = await openWorkflowDb());
  });

  afterAll(() => drop?.());

  beforeEach(async () => {
    await db.delete(user);
    await db.delete(anime);
    await addUser(db, "u1");
  });

  async function runImport(input: {
    source: ImportSource;
    externalUsername?: string;
    payload?: ImportedEntry[];
  }) {
    const created = await createImportJob(db, "u1", input);
    if (!created.ok) throw new Error("an import is already running");
    await (await start(importWorkflow, [created.job.id])).returnValue;
    return (await getLatestImport(db, "u1"))!;
  }

  const listByTitle = async () =>
    new Map((await getUserList(db, "u1")).map((e) => [e.anime.titleRomaji, e]));

  it("imports an AniList list, and reimporting changes nothing", async () => {
    const input = { source: "anilist", externalUsername: "fixture_user" } as const;
    expect(await runImport(input)).toMatchObject({
      status: "done",
      total: 2,
      processed: 2,
      added: 2,
      skipped: [],
    });
    const list = await listByTitle();
    expect(list.get("Sousou no Frieren")).toMatchObject({
      status: "completed",
      progress: 28,
      scoreX10: 95,
      startedAt: "2023-10-01",
      finishedAt: "2024-03-23",
    });
    expect(list.get("ONE PIECE")).toMatchObject({ status: "watching", progress: 1000 });

    expect(await runImport(input)).toMatchObject({
      status: "done",
      added: 0,
      updated: 0,
      unchanged: 2,
    });
  });

  it("imports the rest of a list with odd and repeated entries", async () => {
    const job = await runImport({ source: "anilist", externalUsername: "odd_user" });
    expect(job).toMatchObject({ status: "done", total: 4, processed: 4, added: 2 });
    expect(job.skipped).toEqual([
      { ref: "anilist:unknown", title: "Unknown", reason: "failed" },
      { ref: "anilist:7", title: "Odd", reason: "failed" },
    ]);
  });

  it("imports a MAL list through MAL ids", async () => {
    const job = await runImport({ source: "mal", externalUsername: "fixture_user" });
    expect(job).toMatchObject({ status: "done", total: 4, processed: 4, added: 2 });
    expect(job.skipped.map((s) => [s.ref, s.reason])).toEqual([
      ["mal:99999999", "not_on_anilist"],
      ["mal:205", "not_on_anilist"],
    ]);
    const list = await listByTitle();
    // The source only gives a month, and an import never invents a date.
    expect(list.get("Sousou no Frieren")).toMatchObject({ progress: 28, finishedAt: null });
  });

  it("imports a MAL export from the job payload", async () => {
    const payload = parseMalExport(readFileSync("tests/import/fixtures/mal-export.xml"));
    const job = await runImport({ source: "mal_xml", payload });
    expect(job).toMatchObject({ status: "done", total: 4, added: 2 });
    const [row] = await db.select().from(importJobs).where(eq(importJobs.id, job.id));
    expect(row.payload).toBeNull();
  });

  it("imports every entry of a list longer than one batch", async () => {
    const malIds = Array.from({ length: 620 }, (_, i) => i + 1);
    await db.insert(anime).values(
      malIds.map((malId) => ({
        anilistId: malId,
        malId,
        titleRomaji: `Show ${malId}`,
        episodes: 12,
        syncedAt: new Date(),
      })),
    );
    const payload = malIds.map((malId) => ({
      malId,
      anilistId: null,
      title: `Show ${malId}`,
      status: "watching" as const,
      progress: 1,
      scoreX10: null,
      startedAt: null,
      finishedAt: null,
    }));
    expect(await runImport({ source: "mal_xml", payload })).toMatchObject({
      status: "done",
      total: 620,
      processed: 620,
      added: 620,
    });
  });

  it("keeps local progress that is further along", async () => {
    const { id } = await upsertAnime(db, mapMedia(onePiece));
    await addToList(db, "u1", id, "watching");
    await setProgress(db, "u1", id, 1100);
    expect(await runImport({ source: "mal", externalUsername: "fixture_user" })).toMatchObject({
      added: 1,
      unchanged: 1,
    });
    expect((await listByTitle()).get("ONE PIECE")?.progress).toBe(1100);
  });

  it.each([
    ["anilist", "someone", "user_not_found"],
    ["mal", "nobody", "user_not_found"],
    ["mal", "private_user", "list_private"],
    ["mal", "unavailable_user", "source_unavailable"],
    ["mal", "rejected_user", "source_rejected"],
  ] as const)("%s user %s ends the job with %s", async (source, externalUsername, errorCode) => {
    expect(await runImport({ source, externalUsername })).toMatchObject({
      status: "error",
      errorCode,
    });
  });

  it("ends the job as an error after an unexpected failure", async () => {
    const payload = { not: "a list" } as unknown as ImportedEntry[];
    expect(await runImport({ source: "mal_xml", payload })).toMatchObject({
      status: "error",
      errorCode: "unexpected",
    });
  });

  it("does nothing when the user was deleted before it ran", async () => {
    const created = await createImportJob(db, "u1", { source: "anilist", externalUsername: "x" });
    await db.delete(user);
    await (await start(importWorkflow, [created.job.id])).returnValue;
    expect(await db.select().from(listEntries)).toHaveLength(0);
  });
});
