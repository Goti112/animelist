import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { listEntries } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { InvalidScoreError } from "@/server/list/score";
import {
  addToList,
  AnimeNotFoundError,
  getAnimeUserStats,
  getEntriesFor,
  getListPage,
  getUserList,
  incrementProgress,
  pickPlanned,
  InvalidDateError,
  InvalidProgressError,
  removeFromList,
  setCategoryScores,
  setDates,
  setProgress,
  setScore,
  setStatus,
} from "@/server/list/service";
import { addAnime, addUser } from "../helpers/seed";

const TODAY = "2026-12-20";
const UNKNOWN_ANIME = 999_999;

let db: Db;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00Z`) });
  db = await createTestDb();
  await addUser(db, "a");
  await addUser(db, "b");
});

afterEach(() => {
  vi.useRealTimers();
});

type EntryValues = Partial<typeof listEntries.$inferInsert>;

/** Adds a show with `episodes` to user a's list and returns its id. */
async function given(episodes: number | null, entry: EntryValues = {}) {
  const animeId = await addAnime(db, episodes);
  await db.insert(listEntries).values({ userId: "a", animeId, status: "watching", ...entry });
  return animeId;
}

async function entryOf(userId: string, animeId: number) {
  const [row] = await db
    .select()
    .from(listEntries)
    .where(and(eq(listEntries.userId, userId), eq(listEntries.animeId, animeId)));
  return row;
}

describe("addToList", () => {
  it("adds as planning by default", async () => {
    const animeId = await addAnime(db, 12);
    expect(await addToList(db, "a", animeId)).toMatchObject({
      status: "planning",
      progress: 0,
      startedAt: null,
      finishedAt: null,
    });
  });

  it("returns an existing entry unchanged", async () => {
    const animeId = await given(12, { progress: 5, scoreX10: 80 });
    const before = await entryOf("a", animeId);
    expect(await addToList(db, "a", animeId, "dropped")).toEqual(before);
    expect(await entryOf("a", animeId)).toEqual(before);
  });

  it("fills progress and dates to match the status", async () => {
    expect(await addToList(db, "a", await addAnime(db, 12), "completed")).toMatchObject({
      progress: 12,
      finishedAt: TODAY,
    });
    expect(await addToList(db, "a", await addAnime(db, 12), "watching")).toMatchObject({
      progress: 0,
      startedAt: TODAY,
    });
  });

  it("rejects an anime that does not exist", async () => {
    await expect(addToList(db, "a", UNKNOWN_ANIME)).rejects.toBeInstanceOf(AnimeNotFoundError);
  });
});

describe("incrementProgress", () => {
  it("completes the show on its last episode", async () => {
    const animeId = await given(12, { progress: 11 });
    expect(await incrementProgress(db, "a", animeId)).toMatchObject({
      progress: 12,
      status: "completed",
      finishedAt: TODAY,
    });
  });

  it("stays at the last episode and keeps the finish date", async () => {
    const animeId = await given(12, {
      progress: 12,
      status: "completed",
      finishedAt: "2020-01-01",
    });
    expect(await incrementProgress(db, "a", animeId)).toMatchObject({
      progress: 12,
      finishedAt: "2020-01-01",
    });
  });

  it("never completes a show with an unknown episode count", async () => {
    const animeId = await given(null, { progress: 30 });
    expect(await incrementProgress(db, "a", animeId)).toMatchObject({
      progress: 31,
      status: "watching",
      finishedAt: null,
    });
  });

  it("starts a planned show", async () => {
    const animeId = await given(12, { status: "planning" });
    expect(await incrementProgress(db, "a", animeId)).toMatchObject({
      progress: 1,
      status: "watching",
      startedAt: TODAY,
    });
  });

  it("creates a missing entry as watching", async () => {
    const animeId = await addAnime(db, 12);
    expect(await incrementProgress(db, "a", animeId)).toMatchObject({
      progress: 1,
      status: "watching",
      startedAt: TODAY,
      finishedAt: null,
    });
  });

  it("completes a one-episode show in one go", async () => {
    const expected = { progress: 1, status: "completed", startedAt: TODAY, finishedAt: TODAY };
    const movie = await addAnime(db, 1);
    expect(await incrementProgress(db, "a", movie)).toMatchObject(expected);
    const planned = await given(1, { status: "planning" });
    expect(await incrementProgress(db, "a", planned)).toMatchObject(expected);
  });

  it.each([
    [10, 12],
    [11, 12],
  ])("two at once from %i of 12 reach %i", async (progress, expected) => {
    const animeId = await given(12, { progress });
    await Promise.all([incrementProgress(db, "a", animeId), incrementProgress(db, "a", animeId)]);
    expect((await entryOf("a", animeId)).progress).toBe(expected);
  });

  it("rejects an anime that does not exist", async () => {
    await expect(incrementProgress(db, "a", UNKNOWN_ANIME)).rejects.toBeInstanceOf(
      AnimeNotFoundError,
    );
  });
});

describe("setStatus", () => {
  it("completed fills the progress and finish date", async () => {
    const animeId = await given(24, { progress: 5 });
    expect(await setStatus(db, "a", animeId, "completed")).toMatchObject({
      status: "completed",
      progress: 24,
      finishedAt: TODAY,
    });
  });

  it("completed keeps the progress when the episode count is unknown", async () => {
    const animeId = await given(null, { progress: 5 });
    expect((await setStatus(db, "a", animeId, "completed"))?.progress).toBe(5);
  });

  it("watching sets the start date only once", async () => {
    const fresh = await given(12, { status: "planning" });
    expect((await setStatus(db, "a", fresh, "watching"))?.startedAt).toBe(TODAY);
    const started = await given(12, { status: "paused", startedAt: "2020-01-01" });
    expect((await setStatus(db, "a", started, "watching"))?.startedAt).toBe("2020-01-01");
  });

  it("going back to watching forgets the finish date", async () => {
    const animeId = await given(12, { status: "completed", finishedAt: "2020-01-01" });
    expect((await setStatus(db, "a", animeId, "watching"))?.finishedAt).toBeNull();
  });

  it("returns null when the show is not on the list", async () => {
    expect(await setStatus(db, "a", await addAnime(db, 12), "paused")).toBeNull();
  });
});

describe("setProgress", () => {
  it("clamps to the episode count and completes", async () => {
    const animeId = await given(12);
    expect(await setProgress(db, "a", animeId, 50)).toMatchObject({
      progress: 12,
      status: "completed",
      finishedAt: TODAY,
    });
  });

  it("does not clamp when the episode count is unknown", async () => {
    expect((await setProgress(db, "a", await given(null), 1200))?.progress).toBe(1200);
  });

  it("starts a planned show only above zero", async () => {
    const animeId = await given(12, { status: "planning" });
    expect((await setProgress(db, "a", animeId, 0))?.status).toBe("planning");
    expect((await setProgress(db, "a", animeId, 3))?.status).toBe("watching");
  });

  it.each([-1, 1.5, NaN, 1e12])("rejects %d", async (n) => {
    const animeId = await given(null, { progress: 4 });
    await expect(setProgress(db, "a", animeId, n)).rejects.toBeInstanceOf(InvalidProgressError);
    expect((await entryOf("a", animeId)).progress).toBe(4);
  });
});

describe("scores", () => {
  it("sets and clears the global score", async () => {
    const animeId = await given(12);
    expect((await setScore(db, "a", animeId, "8.5"))?.scoreX10).toBe(85);
    expect((await setScore(db, "a", animeId, null))?.scoreX10).toBeNull();
  });

  it("leaves the entry untouched on an invalid score", async () => {
    const animeId = await given(12, { scoreX10: 80 });
    await expect(setScore(db, "a", animeId, 7.3)).rejects.toBeInstanceOf(InvalidScoreError);
    expect((await entryOf("a", animeId)).scoreX10).toBe(80);
  });

  it("changes only the category scores it is given", async () => {
    const animeId = await given(12, { scoreX10: 80, storyX10: 70, musicX10: 60 });
    expect(await setCategoryScores(db, "a", animeId, { story: 9, music: null })).toMatchObject({
      scoreX10: 80,
      storyX10: 90,
      musicX10: null,
      animationX10: null,
    });
  });

  it("never touches another user's entry", async () => {
    const animeId = await given(12, { scoreX10: 50 });
    const before = await entryOf("a", animeId);
    expect(await setScore(db, "b", animeId, 9)).toBeNull();
    expect(await setStatus(db, "b", animeId, "dropped")).toBeNull();
    expect(await setProgress(db, "b", animeId, 3)).toBeNull();
    expect(await setCategoryScores(db, "b", animeId, { story: 1 })).toBeNull();
    expect(await removeFromList(db, "b", animeId)).toBe(false);
    await incrementProgress(db, "b", animeId);
    expect(await entryOf("a", animeId)).toEqual(before);
  });
});

describe("removeFromList", () => {
  it("removes the entry once", async () => {
    const animeId = await given(12);
    expect(await removeFromList(db, "a", animeId)).toBe(true);
    expect(await removeFromList(db, "a", animeId)).toBe(false);
  });
});

describe("getUserList", () => {
  it("lists only the user's entries with their anime, latest update first", async () => {
    const first = await given(12);
    const second = await given(24, { status: "planning" });
    await addToList(db, "b", first);
    // PGlite takes now() from the faked clock.
    vi.setSystemTime(new Date(`${TODAY}T12:00:01Z`));
    await setScore(db, "a", first, 9);
    const list = await getUserList(db, "a");
    expect(list.map((e) => e.animeId)).toEqual([first, second]);
    expect(list[0]).toMatchObject({ scoreX10: 90, anime: { id: first, episodes: 12 } });
  });

  it("filters by status", async () => {
    await given(12);
    const planned = await given(12, { status: "planning" });
    const list = await getUserList(db, "a", { status: "planning" });
    expect(list.map((e) => e.animeId)).toEqual([planned]);
  });
});

describe("getAnimeUserStats", () => {
  it("averages the scores that exist", async () => {
    await addUser(db, "c");
    const animeId = await given(12, { scoreX10: 80 });
    await db.insert(listEntries).values([
      { userId: "b", animeId, status: "completed", scoreX10: 90 },
      { userId: "c", animeId, status: "planning" },
    ]);
    expect(await getAnimeUserStats(db, animeId)).toEqual({ members: 3, averageX10: 85 });
  });

  it("has no average without scores", async () => {
    const stats = await getAnimeUserStats(db, await addAnime(db, 12));
    expect(stats).toEqual({ members: 0, averageX10: null });
  });
});

describe("getEntriesFor", () => {
  it("returns the user's entries among the given shows, by anime id", async () => {
    const mine = await given(12);
    await given(12);
    const theirs = await addAnime(db, 12);
    await addToList(db, "b", theirs);
    const entries = await getEntriesFor(db, "a", [mine, theirs]);
    expect([...entries.keys()]).toEqual([mine]);
    expect(entries.get(mine)).toMatchObject({ userId: "a", animeId: mine });
  });

  it("accepts no shows at all", async () => {
    expect((await getEntriesFor(db, "a", [])).size).toBe(0);
  });
});

describe("statusChangedAt", () => {
  const OLD = new Date("2020-01-01T00:00:00Z");
  const changed = async (animeId: number) => (await entryOf("a", animeId)).statusChangedAt;

  it("is set when a show is added", async () => {
    for (const add of [addToList, incrementProgress]) {
      const animeId = await addAnime(db, 12);
      await add(db, "a", animeId);
      expect(await changed(animeId)).toBeInstanceOf(Date);
    }
  });

  it("moves when the status does, whatever changes it", async () => {
    const starts = await given(12, { status: "planning", statusChangedAt: OLD });
    await incrementProgress(db, "a", starts);
    const completes = await given(12, { progress: 11, statusChangedAt: OLD });
    await incrementProgress(db, "a", completes);
    const jumps = await given(12, { statusChangedAt: OLD });
    await setProgress(db, "a", jumps, 12);
    const chosen = await given(12, { statusChangedAt: OLD });
    await setStatus(db, "a", chosen, "dropped");
    for (const id of [starts, completes, jumps, chosen]) {
      expect((await changed(id))!.getTime()).toBeGreaterThan(OLD.getTime());
    }
  });

  it("stays when the status does", async () => {
    const animeId = await given(12, { progress: 3, statusChangedAt: OLD });
    await incrementProgress(db, "a", animeId);
    await setProgress(db, "a", animeId, 6);
    await setStatus(db, "a", animeId, "watching");
    await setScore(db, "a", animeId, 8);
    await addToList(db, "a", animeId);
    expect(await changed(animeId)).toEqual(OLD);
  });
});

describe("getListPage", () => {
  /** Adds a show to a's list, updated `minutesAgo`. */
  async function show(title: string, minutesAgo: number, entry: EntryValues = {}, english?: string) {
    const animeId = await addAnime(db, 12, { titleRomaji: title, titleEnglish: english });
    const updatedAt = new Date(Date.UTC(2026, 0, 1) - minutesAgo * 60_000);
    await db.insert(listEntries).values({ userId: "a", animeId, status: "completed", updatedAt, ...entry });
  }
  const open = async (options: Partial<Parameters<typeof getListPage>[2]> = {}) => {
    const page = await getListPage(db, "a", { status: "completed", ...options });
    return { ...page, titles: page.entries.map((e) => e.anime.titleRomaji) };
  };

  it("without a section opens what they watch, else what they plan, else whatever there is", async () => {
    expect((await open({ status: null })).status).toBe("watching");
    await show("Dropped", 1, { status: "dropped" });
    expect((await open({ status: null })).status).toBe("dropped");
    await show("Done", 1);
    expect((await open({ status: null })).status).toBe("completed");
    await show("Planned", 2, { status: "planning" });
    expect(await open({ status: null })).toMatchObject({ status: "planning", titles: ["Planned"] });
    await show("Now", 3, { status: "watching" });
    expect(await open({ status: null })).toMatchObject({ status: "watching", titles: ["Now"] });
    expect(await open({ status: "paused" })).toMatchObject({ status: "paused", titles: [] });
  });

  it("sorts by last update, title or score", async () => {
    await show("Bleach", 1, { scoreX10: 70 });
    await show("Zeta", 2, { scoreX10: 90 }, "apple");
    await show("Akira", 3);
    expect((await open()).titles).toEqual(["Bleach", "Zeta", "Akira"]);
    // By the title shown, which is the English one when there is one.
    expect((await open({ sort: "title" })).titles).toEqual(["Akira", "Zeta", "Bleach"]);
    expect((await open({ sort: "score" })).titles).toEqual(["Zeta", "Bleach", "Akira"]);
  });

  it("counts the whole list, whatever is filtered", async () => {
    await show("Bleach", 1);
    await show("Akira", 2, { status: "watching" });
    const page = await open({ query: "nothing" });
    expect(page).toMatchObject({ titles: [], total: 0, page: 1, pageCount: 1 });
    expect(page.counts).toEqual({ watching: 1, completed: 1, planning: 0, paused: 0, dropped: 0 });
  });

  it("filters by any title, literally", async () => {
    await show("Sousou no Frieren", 1, {}, "Frieren");
    await show("100%", 2);
    expect((await open({ query: " SOUSOU " })).titles).toEqual(["Sousou no Frieren"]);
    expect((await open({ query: "%" })).titles).toEqual(["100%"]);
  });

  it("gives 50 to a page and clamps the page", async () => {
    for (let i = 0; i < 51; i++) await show(`Show ${i}`, i);
    expect(await open()).toMatchObject({ total: 51, page: 1, pageCount: 2 });
    expect((await open({ page: 2 })).titles).toEqual(["Show 50"]);
    expect((await open({ page: 99 })).page).toBe(2);
    expect((await open({ page: NaN })).page).toBe(1);
  });

  it("never shows someone else's", async () => {
    const animeId = await addAnime(db, 12);
    await addToList(db, "b", animeId, "completed");
    expect(await open()).toMatchObject({ total: 0, titles: [] });
  });
});

describe("setProgress on a completed show", () => {
  it("goes back to watching when the last episode was a slip", async () => {
    const animeId = await given(12, { status: "completed", progress: 12, finishedAt: TODAY });
    expect(await setProgress(db, "a", animeId, 11)).toMatchObject({
      status: "watching",
      progress: 11,
      finishedAt: null,
    });
  });

  it("stays completed at the last episode, or while the total is unknown", async () => {
    const known = await given(12, { status: "completed", progress: 12, finishedAt: "2020-01-01" });
    expect(await setProgress(db, "a", known, 12)).toMatchObject({ finishedAt: "2020-01-01" });
    const unknown = await given(null, { status: "completed", progress: 5 });
    expect((await setProgress(db, "a", unknown, 4))?.status).toBe("completed");
  });
});

describe("completing a show by mistake", () => {
  it("goes back to the episode it was on, through any other statuses", async () => {
    const animeId = await given(12, { progress: 3 });
    expect((await setStatus(db, "a", animeId, "completed"))?.progress).toBe(12);
    await setStatus(db, "a", animeId, "completed");
    expect(await setStatus(db, "a", animeId, "planning")).toMatchObject({ progress: 3 });
    expect(await setStatus(db, "a", animeId, "paused")).toMatchObject({
      status: "paused",
      progress: 3,
      finishedAt: null,
    });
  });

  it("does not leave a finish date when it is dropped instead", async () => {
    const animeId = await given(12, { progress: 3 });
    await setStatus(db, "a", animeId, "completed");
    expect(await setStatus(db, "a", animeId, "dropped")).toMatchObject({
      progress: 3,
      finishedAt: null,
    });
  });

  it("forgets that episode once the progress changes", async () => {
    const animeId = await given(12, { progress: 3 });
    await setStatus(db, "a", animeId, "completed");
    await setProgress(db, "a", animeId, 11);
    await incrementProgress(db, "a", animeId);
    expect((await setStatus(db, "a", animeId, "watching"))?.progress).toBe(12);
  });
});

it("a null byte in the title filter matches as if it were not there", async () => {
  await given(12);
  expect((await getListPage(db, "a", { status: "watching", query: "\0" })).total).toBe(1);
});

describe("setDates", () => {
  it("sets one date without touching the other, and clears it", async () => {
    const animeId = await given(12, { startedAt: "2026-01-01" });
    expect(await setDates(db, "a", animeId, { finishedAt: "2026-02-01" })).toMatchObject({
      startedAt: "2026-01-01",
      finishedAt: "2026-02-01",
    });
    expect(await setDates(db, "a", animeId, { startedAt: null })).toMatchObject({
      startedAt: null,
      finishedAt: "2026-02-01",
    });
  });

  it("refuses what is not a date, and finishing before starting", async () => {
    const animeId = await given(12, { startedAt: "2026-03-01" });
    for (const finishedAt of ["2026-02-30", "yesterday", "0001-01-01", "2026-02-28", 5]) {
      await expect(setDates(db, "a", animeId, { finishedAt })).rejects.toThrow(InvalidDateError);
    }
    expect((await entryOf("a", animeId)).finishedAt).toBeNull();
  });

  it("is null for a show not on the list", async () => {
    expect(await setDates(db, "b", await given(12), { startedAt: "2026-01-01" })).toBeNull();
  });
});

it("progress left behind by an old completion is not brought back once the show moved on", async () => {
  const animeId = await given(24, { progress: 20, progressBeforeCompleted: 3 });
  expect(await setStatus(db, "a", animeId, "paused")).toMatchObject({
    progress: 20,
    progressBeforeCompleted: null,
  });
});

describe("leaving completed by mistake", () => {
  const OLD = "2024-05-06";
  const finished = { status: "completed", progress: 12, finishedAt: OLD } as const;

  it.each(["watching", "paused", "dropped", "planning"] as const)(
    "gives the finish date back after %s",
    async (slip) => {
      const animeId = await given(12, finished);
      await setStatus(db, "a", animeId, slip);
      expect(await setStatus(db, "a", animeId, "completed")).toMatchObject({
        finishedAt: OLD,
        startedAt: null,
        previousFinishedAt: null,
      });
    },
  );

  it("survives passing through several statuses, also when completed by hand", async () => {
    const animeId = await given(12, { ...finished, progressBeforeCompleted: 3 });
    await setStatus(db, "a", animeId, "watching");
    await setStatus(db, "a", animeId, "paused");
    expect((await setStatus(db, "a", animeId, "completed"))?.finishedAt).toBe(OLD);
  });

  it("survives a stop on the way back to watching", async () => {
    const animeId = await given(12, finished);
    await setStatus(db, "a", animeId, "paused");
    await setStatus(db, "a", animeId, "watching");
    expect(await setStatus(db, "a", animeId, "completed")).toMatchObject({
      startedAt: null,
      finishedAt: OLD,
    });
  });

  it("is a new finish after watching more of a show of unknown length", async () => {
    const animeId = await given(null, finished);
    await setStatus(db, "a", animeId, "watching");
    await incrementProgress(db, "a", animeId);
    expect((await setStatus(db, "a", animeId, "completed"))?.finishedAt).toBe(TODAY);
  });

  it("is a new finish once episodes were watched again", async () => {
    const animeId = await given(12, finished);
    await setStatus(db, "a", animeId, "watching");
    await setProgress(db, "a", animeId, 1);
    expect((await setStatus(db, "a", animeId, "completed"))?.finishedAt).toBe(TODAY);
  });

  it("does not bring back a date from before the start, or one the user cleared", async () => {
    const restarted = await given(12, finished);
    await setStatus(db, "a", restarted, "watching");
    await setDates(db, "a", restarted, { startedAt: TODAY });
    expect((await setStatus(db, "a", restarted, "completed"))?.finishedAt).toBe(TODAY);

    const cleared = await given(12, finished);
    await setStatus(db, "a", cleared, "paused");
    await setDates(db, "a", cleared, { finishedAt: null });
    expect((await setStatus(db, "a", cleared, "completed"))?.finishedAt).toBe(TODAY);
  });
});

describe("pickPlanned", () => {
  beforeEach(() => addUser(db, "picker"));

  it("picks among what is planned, and in time everything", async () => {
    const planned = [await addAnime(db, 12), await addAnime(db, 12)];
    for (const id of planned) await addToList(db, "picker", id);
    const watching = await addAnime(db, 12);
    await addToList(db, "picker", watching);
    await setStatus(db, "picker", watching, "watching");
    const ids = await db.query.anime.findMany({ columns: { id: true, anilistId: true } });
    const idOf = new Map(ids.map((show) => [show.anilistId, show.id]));
    const picked = new Set<number | undefined>();
    for (let i = 0; i < 60; i++) picked.add(idOf.get((await pickPlanned(db, "picker"))!));
    expect([...picked].sort()).toEqual(planned.sort());
  });

  it("leaves what is not out yet for when there is nothing else", async () => {
    const later = await addAnime(db, 12, { status: "NOT_YET_RELEASED", anilistId: 900_001 });
    await addToList(db, "picker", later);
    expect(await pickPlanned(db, "picker")).toBe(900_001);
    await addToList(db, "picker", await addAnime(db, 12, { anilistId: 900_002 }));
    for (let i = 0; i < 20; i++) expect(await pickPlanned(db, "picker")).toBe(900_002);
  });

  it("is null when nothing is planned", async () => {
    expect(await pickPlanned(db, "picker")).toBeNull();
  });
});
