import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { follow } from "@/server/social/follows";
import { getPeoplePage } from "@/server/social/people";
import { addPeople, makePrivate } from "../helpers/people";
import { addUser } from "../helpers/seed";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await addPeople(db, "ana", "bea", "carl", "dora");
  // Ana is followed by bea, carl and dora, and follows bea.
  for (const name of ["bea", "carl", "dora"]) await follow(db, `id-${name}`, "ana");
  await follow(db, "id-ana", "bea");
});

const visible = async (viewerId: string | null, which: "followers" | "following" = "followers") => {
  const page = await getPeoplePage(db, { username: "Ana", viewerId, which });
  if (page?.kind !== "visible") throw new Error("Not visible");
  return page;
};
const names = (page: Awaited<ReturnType<typeof visible>>) => page.people.map((p) => p.username);

describe("getPeoplePage", () => {
  it("lists either side by name, with both counts", async () => {
    const followers = await visible(null);
    expect(followers).toMatchObject({ username: "ana", followers: 3, following: 1, hidden: 0 });
    expect(names(followers)).toEqual(["bea", "carl", "dora"]);
    expect(names(await visible(null, "following"))).toEqual(["bea"]);
  });

  it("says who the viewer follows and which one is the viewer", async () => {
    await follow(db, "id-bea", "carl");
    const page = await visible("id-bea");
    expect(page.isOwner).toBe(false);
    expect(page.people).toEqual([
      { username: "bea", isPublic: true, isFollowed: false, isViewer: true },
      { username: "carl", isPublic: true, isFollowed: true, isViewer: false },
      { username: "dora", isPublic: true, isFollowed: false, isViewer: false },
    ]);
  });

  it("only counts private people for visitors, and names them for the owner", async () => {
    await makePrivate(db, "bea");
    for (const viewer of [null, "id-carl"]) {
      const page = await visible(viewer);
      expect(page).toMatchObject({ followers: 3, hidden: 1 });
      expect(JSON.stringify(page)).not.toContain("bea");
    }
    const own = await visible("id-ana");
    expect(own).toMatchObject({ isOwner: true, hidden: 0 });
    expect(own.people[0]).toEqual({
      username: "bea",
      isPublic: false,
      isFollowed: true,
      isViewer: false,
    });
  });

  it("keeps a private profile's lists for its owner", async () => {
    await makePrivate(db, "ana");
    for (const viewerId of [null, "id-bea"]) {
      expect(await getPeoplePage(db, { username: "ana", viewerId, which: "followers" })).toEqual({
        kind: "private",
        username: "ana",
      });
    }
    expect(names(await visible("id-ana"))).toHaveLength(3);
  });

  it("counts a follower who has no username yet", async () => {
    await addUser(db, "id-new");
    await follow(db, "id-new", "ana");
    expect(await visible("id-ana")).toMatchObject({ followers: 4, hidden: 1 });
  });

  it("knows nobody by an unknown name", async () => {
    expect(
      await getPeoplePage(db, { username: "nobody", viewerId: null, which: "followers" }),
    ).toBeNull();
  });
});
