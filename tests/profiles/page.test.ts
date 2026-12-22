import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { listEntries, type ListStatus, profiles } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { setFavorites } from "@/server/profiles/favorites";
import { getProfilePage } from "@/server/profiles/page";
import { createProfile } from "@/server/profiles/service";
import { follow } from "@/server/social/follows";
import { addAnime, addUser } from "../helpers/seed";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await addUser(db, "owner-id");
  await addUser(db, "other-id");
  await createProfile(db, "owner-id", "miquel");
});

/** Adds a show updated `minutesAgo`. */
async function add(title: string, { adult = false, status = "completed" as ListStatus, minutesAgo = 0 } = {}) {
  const animeId = await addAnime(db, 12, { titleRomaji: title, isAdult: adult });
  const updatedAt = new Date(Date.UTC(2026, 0, 1) - minutesAgo * 60_000);
  await db.insert(listEntries).values({ userId: "owner-id", animeId, status, progress: 2, scoreX10: 80, updatedAt });
  return animeId;
}

async function open(viewerId: string | null, extra: { status?: ListStatus; page?: number } = {}) {
  const page = await getProfilePage(db, { username: "miquel", viewerId, ...extra });
  if (page?.kind !== "visible") throw new Error(`Not visible: ${JSON.stringify(page)}`);
  return page;
}

const titles = (entries: { titleRomaji: string }[]) => entries.map((e) => e.titleRomaji);
const makePrivate = () =>
  db.update(profiles).set({ isPublic: false }).where(eq(profiles.userId, "owner-id"));

describe("who sees what", () => {
  it("shows the owner everything", async () => {
    const adult = await add("Adult", { adult: true });
    const clean = await add("Clean", { minutesAgo: 1 });
    await setFavorites(db, "owner-id", [adult, clean]);
    const page = await open("owner-id");
    expect(page).toMatchObject({ username: "miquel", isOwner: true, isPublic: true, hasAdult: true });
    expect(titles(page.favorites)).toEqual(["Adult", "Clean"]);
    expect(titles(page.list.entries)).toEqual(["Adult", "Clean"]);
    expect(page.stats.byStatus.completed).toBe(2);
  });

  it.each([null, "other-id"])("gives viewer %s no trace of adult shows", async (viewer) => {
    const first = await add("First");
    const last = await add("Last", { minutesAgo: 2 });
    await setFavorites(db, "owner-id", [last, first]);
    const clean = await open(viewer);
    const adult = await add("Adult", { adult: true, minutesAgo: 1 });
    await setFavorites(db, "owner-id", [last, adult, first]);
    expect(await open(viewer)).toEqual(clean);
    expect(clean).toMatchObject({ isOwner: false, hasAdult: false });
    expect(titles(clean.favorites)).toEqual(["Last", "First"]);
  });

  it("does not count adult shows in a visitor's pages", async () => {
    for (let i = 0; i < 50; i++) await add(`Show ${i}`);
    await add("Adult", { adult: true });
    expect((await open(null)).list.pageCount).toBe(1);
    expect((await open("owner-id")).list.pageCount).toBe(2);
  });

  it("gives visitors of a private profile the name and nothing else", async () => {
    await add("Clean");
    await makePrivate();
    for (const viewerId of [null, "other-id"]) {
      expect(await getProfilePage(db, { username: "miquel", viewerId })).toEqual({
        kind: "private",
        username: "miquel",
      });
    }
    expect(await open("owner-id")).toMatchObject({ isOwner: true, isPublic: false });
  });

  it("finds the user in any case, and nobody when there is none", async () => {
    expect((await getProfilePage(db, { username: "MiQuel", viewerId: null }))?.username).toBe("miquel");
    expect(await getProfilePage(db, { username: "nobody", viewerId: null })).toBeNull();
  });

  it("never hands out the user id or email", async () => {
    await add("Clean");
    for (const viewer of [null, "owner-id"]) {
      expect(JSON.stringify(await open(viewer))).not.toMatch(/owner-id|test\.dev/);
    }
  });
});

describe("follows", () => {
  it("counts them, and says whether the viewer is one", async () => {
    await createProfile(db, "other-id", "other");
    await follow(db, "other-id", "miquel");
    expect(await open("other-id")).toMatchObject({ followers: 1, following: 0, isFollowed: true });
    expect(await open(null)).toMatchObject({ followers: 1, isFollowed: false });
    expect(await open("owner-id")).toMatchObject({ followers: 1, isFollowed: false });
  });
});

describe("list", () => {
  it("puts the latest update first, 50 to a page", async () => {
    for (let i = 0; i < 51; i++) await add(`Show ${i}`, { minutesAgo: i });
    const first = await open(null);
    expect(first.list).toMatchObject({ page: 1, pageCount: 2, status: null });
    expect(first.list.entries).toHaveLength(50);
    expect(first.list.entries[0]).toEqual({
      animeId: expect.any(Number),
      anilistId: expect.any(Number),
      titleRomaji: "Show 0",
      titleEnglish: null,
      coverUrl: null,
      episodes: 12,
      status: "completed",
      progress: 2,
      scoreX10: 80,
    });
    expect(titles((await open(null, { page: 2 })).list.entries)).toEqual(["Show 50"]);
  });

  it("turns any page number into one that exists", async () => {
    for (let i = 0; i < 51; i++) await add(`Show ${i}`);
    for (const page of [0, -1, 1.5, NaN, Infinity]) {
      expect((await open(null, { page })).list.page, String(page)).toBe(1);
    }
    for (const page of [999_999, 1e300]) {
      expect((await open(null, { page })).list.page, String(page)).toBe(2);
    }
  });

  it("filters by status, leaving the stats whole", async () => {
    await add("Seen");
    await add("Now", { status: "watching" });
    const page = await open(null, { status: "watching" });
    expect(titles(page.list.entries)).toEqual(["Now"]);
    expect(page.stats.byStatus).toMatchObject({ watching: 1, completed: 1 });
    expect((await open(null, { status: "paused" })).list).toEqual({
      entries: [],
      status: "paused",
      page: 1,
      pageCount: 1,
    });
  });
});
