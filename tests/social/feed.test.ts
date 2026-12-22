import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import type { ListStatus } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { getFeed } from "@/server/social/feed";
import { follow, unfollow } from "@/server/social/follows";
import { addPeople, addShow, list, makePrivate } from "../helpers/people";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await addPeople(db, "ana", "bea", "carl");
  await follow(db, "id-ana", "bea");
});

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
const post = async (
  who: string,
  title: string,
  minute: number,
  { adult = false, status = "completed" as ListStatus } = {},
) =>
  list(db, who, await addShow(db, title, { isAdult: adult }), {
    status,
    scoreX10: 95,
    statusChangedAt: at(minute),
  });
const titles = async () => (await getFeed(db, "id-ana")).items.map((i) => i.anime.titleRomaji);

describe("getFeed", () => {
  it("shows the latest from the people followed", async () => {
    await follow(db, "id-ana", "carl");
    await post("bea", "Old", 1);
    await post("carl", "New", 2, { status: "watching" });
    await post("ana", "Mine", 3);
    const { items, next } = await getFeed(db, "id-ana");
    expect(next).toBeNull();
    expect(items).toEqual([
      expect.objectContaining({ username: "carl", status: "watching", at: at(2) }),
      {
        id: expect.any(Number),
        username: "bea",
        status: "completed",
        scoreX10: 95,
        at: at(1),
        anime: { anilistId: expect.any(Number), titleRomaji: "Old", titleEnglish: null, coverUrl: null },
      },
    ]);
    expect(JSON.stringify(items)).not.toMatch(/id-|test\.dev/);
  });

  it("leaves out imports, adult shows, private profiles and people no longer followed", async () => {
    await follow(db, "id-ana", "carl");
    await list(db, "bea", await addShow(db, "Imported"));
    await post("bea", "Adult", 1, { adult: true });
    await post("bea", "Shown", 2);
    await post("carl", "Hidden", 3);
    await makePrivate(db, "carl");
    expect(await titles()).toEqual(["Shown"]);
    await unfollow(db, "id-ana", "bea");
    expect(await titles()).toEqual([]);
  });

  it("pages without skipping or repeating, even at the same instant", async () => {
    for (let i = 0; i < 65; i++) await post("bea", `S${i}`, Math.floor(i / 40));
    const seen: string[] = [];
    let before: string | undefined;
    for (let page = 0; page < 3; page++) {
      const { items, next } = await getFeed(db, "id-ana", { before });
      seen.push(...items.map((i) => i.anime.titleRomaji));
      expect(next === null).toBe(page === 2);
      before = next ?? undefined;
    }
    expect(seen).toHaveLength(65);
    expect(new Set(seen).size).toBe(65);
  });

  it.each(["", "abc", "1_", "_1", "99999999999999999999_1", "1_99999999999", "1_1_1", "999999999999999_1"])(
    "starts over with the broken cursor %j",
    async (before) => {
      await post("bea", "Shown", 1);
      expect((await getFeed(db, "id-ana", { before })).items).toHaveLength(1);
    },
  );
});
