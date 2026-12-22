import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { listEntries, type ListEntry } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { mergeImportedEntries } from "@/server/import/merge";
import type { ImportedEntry } from "@/server/import/normalize";
import { mergeOne } from "../helpers/merge";
import { addAnime, addUser } from "../helpers/seed";

let db: Db;

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date("2026-12-21T12:00:00Z"), toFake: ["Date"] });
  db = await createTestDb();
  await addUser(db, "a");
  await addUser(db, "b");
});

afterEach(() => vi.useRealTimers());

const imported = (extra: Partial<ImportedEntry>): ImportedEntry => ({
  malId: 1,
  anilistId: null,
  title: "Show",
  status: "watching",
  progress: 0,
  scoreX10: null,
  startedAt: null,
  finishedAt: null,
  ...extra,
});

/** Seeds user a's entry (when given), merges `entry` and returns the outcome and the row. */
async function merge(
  episodes: number | null,
  local: Partial<ListEntry> | null,
  entry: Partial<ImportedEntry>,
) {
  const animeId = await addAnime(db, episodes);
  if (local) {
    await db.insert(listEntries).values({
      userId: "a",
      animeId,
      status: "watching",
      updatedAt: new Date("2020-01-01T00:00:00Z"),
      ...local,
    });
  }
  const outcome = await mergeOne(db, "a", { id: animeId, episodes }, imported(entry));
  return { outcome, animeId, row: await entryOf("a", animeId) };
}

async function entryOf(userId: string, animeId: number) {
  const [row] = await db
    .select()
    .from(listEntries)
    .where(and(eq(listEntries.userId, userId), eq(listEntries.animeId, animeId)));
  return row;
}

describe("merging an entry, new show", () => {
  it("fills the episodes of a completed show and never invents dates", async () => {
    const dated = await merge(12, null, {
      status: "completed",
      progress: 3,
      finishedAt: "2024-02-03",
    });
    expect(dated.outcome).toBe("added");
    expect(dated.row).toMatchObject({
      status: "completed",
      progress: 12,
      finishedAt: "2024-02-03",
    });

    const undated = await merge(12, null, { status: "completed", progress: 3 });
    expect(undated.row).toMatchObject({ startedAt: null, finishedAt: null });
  });

  it("caps progress at the last episode, which completes the show", async () => {
    const { row } = await merge(12, null, { progress: 50 });
    expect(row).toMatchObject({ progress: 12, status: "completed", finishedAt: null });
  });

  it("stores a planned show as it is", async () => {
    const { outcome, row } = await merge(12, null, { status: "planning", scoreX10: 70 });
    expect(outcome).toBe("added");
    expect(row).toMatchObject({ progress: 0, status: "planning", scoreX10: 70 });
  });

  it("survives an absurd progress", async () => {
    const { row } = await merge(null, null, { progress: 1e12 });
    expect(row).toMatchObject({ progress: 100_000, status: "watching" });
  });
});

describe("merging an entry, show already on the list", () => {
  it("leaves an entry that is further along alone", async () => {
    const { outcome, row } = await merge(24, { progress: 15 }, { progress: 10 });
    expect(outcome).toBe("unchanged");
    expect(row).toMatchObject({ progress: 15, status: "watching" });
    expect(row.updatedAt).toEqual(new Date("2020-01-01T00:00:00Z"));
  });

  it("takes a greater progress and its status", async () => {
    const ahead = await merge(24, { progress: 10 }, { progress: 20 });
    expect(ahead.outcome).toBe("updated");
    expect(ahead.row).toMatchObject({ progress: 20, status: "watching" });
    expect(ahead.row.updatedAt.getTime()).toBeGreaterThan(Date.parse("2020-01-01"));

    const dropped = await merge(24, { progress: 10 }, { progress: 15, status: "dropped" });
    expect(dropped.row).toMatchObject({ progress: 15, status: "dropped" });
  });

  it("completes a show without lowering its progress", async () => {
    const { outcome, row } = await merge(
      null,
      { progress: 5 },
      { status: "completed", progress: 3 },
    );
    expect(outcome).toBe("updated");
    expect(row).toMatchObject({ status: "completed", progress: 5 });
  });

  it("only fills an empty score", async () => {
    const kept = await merge(24, { scoreX10: 80 }, { scoreX10: 95 });
    expect(kept.outcome).toBe("unchanged");
    expect(kept.row.scoreX10).toBe(80);

    const filled = await merge(24, { progress: 5 }, { scoreX10: 95 });
    expect(filled.outcome).toBe("updated");
    expect(filled.row).toMatchObject({ scoreX10: 95, progress: 5, status: "watching" });
  });

  it("leaves out a start after the finish, on a new entry and on one without dates", async () => {
    const dates = { startedAt: "2021-01-01", finishedAt: "2019-02-01" };
    const expected = { startedAt: null, finishedAt: "2019-02-01" };
    expect((await merge(24, null, dates)).row).toMatchObject(expected);
    expect((await merge(24, { progress: 5 }, dates)).row).toMatchObject(expected);
  });

  it("only fills empty dates", async () => {
    const { row } = await merge(
      24,
      { startedAt: "2021-01-01" },
      { startedAt: "2019-01-01", finishedAt: "2019-02-01" },
    );
    // Finished before it was started: the user's own date stands, the other is left out.
    expect(row).toMatchObject({ startedAt: "2021-01-01", finishedAt: null });
  });

  it("changes nothing the second time", async () => {
    const entry = { progress: 7, scoreX10: 80, startedAt: "2021-01-01" };
    const { outcome, animeId } = await merge(24, null, entry);
    expect(outcome).toBe("added");
    const again = await mergeOne(db, "a", { id: animeId, episodes: 24 }, imported(entry));
    expect(again).toBe("unchanged");
  });

  it("never touches another user's entry", async () => {
    const animeId = await addAnime(db, 24);
    await db.insert(listEntries).values({ userId: "b", animeId, status: "paused", progress: 2 });
    const before = await entryOf("b", animeId);
    await mergeOne(db, "a", { id: animeId, episodes: 24 }, imported({ progress: 20 }));
    expect(await entryOf("b", animeId)).toEqual(before);
  });
});

describe("statusChangedAt", () => {
  const OLD = new Date("2020-01-01T00:00:00Z");

  it("is empty for imported shows and when an import changes the status", async () => {
    expect((await merge(12, null, {})).row.statusChangedAt).toBeNull();
    const { row } = await merge(12, { progress: 1, statusChangedAt: OLD }, { status: "completed" });
    expect(row).toMatchObject({ status: "completed", statusChangedAt: null });
  });

  it("stays when the import keeps the status", async () => {
    const local = { progress: 1, statusChangedAt: OLD };
    expect((await merge(12, local, { progress: 3 })).row.statusChangedAt).toEqual(OLD);
    expect((await merge(12, local, { scoreX10: 80 })).row.statusChangedAt).toEqual(OLD);
  });
});

it("dates its change when it happens, not when the batch began", async () => {
  // The database takes its clock from here.
  vi.useRealTimers();
  const animeId = await addAnime(db, 24);
  await db.insert(listEntries).values({ userId: "a", animeId, status: "watching", progress: 1 });
  await db.transaction(async (tx) => {
    const [{ began }] = (await tx.execute<{ began: string }>(sql`select now()::text as began`)).rows;
    await new Promise((resolve) => setTimeout(resolve, 50));
    await mergeOne(tx, "a", { id: animeId, episodes: 24 }, imported({ progress: 9 }));
    const [row] = await tx.select().from(listEntries).where(eq(listEntries.animeId, animeId));
    expect(row.updatedAt.getTime()).toBeGreaterThan(new Date(began).getTime() + 40);
  });
});

describe("mergeImportedEntries", () => {
  it("merges several shows at once, each by its own episodes", async () => {
    const short = await addAnime(db, 12);
    const long = await addAnime(db, 24);
    const same = await addAnime(db, 24);
    const fresh = await addAnime(db, null);
    for (const [animeId, progress] of [[short, 5], [long, 5], [same, 9]]) {
      await db.insert(listEntries).values({ userId: "a", animeId, status: "watching", progress });
    }
    const item = (id: number, episodes: number | null, progress: number) => ({
      anime: { id, episodes },
      entry: imported({ progress, status: "paused" }),
    });
    const items = [item(short, 12, 12), item(long, 24, 12), item(same, 24, 9), item(fresh, null, 2)];
    expect(await mergeImportedEntries(db, "a", items)).toEqual({
      added: 1,
      updated: 2,
      unchanged: 1,
    });
    expect(await entryOf("a", short)).toMatchObject({ status: "completed", progress: 12 });
    expect(await entryOf("a", long)).toMatchObject({ status: "paused", progress: 12 });
    expect(await entryOf("a", same)).toMatchObject({ status: "watching", progress: 9 });
    expect(await entryOf("a", fresh)).toMatchObject({ status: "paused", progress: 2 });
  });

  it("does nothing without entries", async () => {
    expect(await mergeImportedEntries(db, "a", [])).toEqual({ added: 0, updated: 0, unchanged: 0 });
  });
});
