import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { user } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import {
  follow,
  getFollowCounts,
  getFollowers,
  getFollowing,
  isFollowing,
  removeFollower,
  searchProfiles,
  unfollow,
} from "@/server/social/follows";
import { addPeople, makePrivate } from "../helpers/people";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await addPeople(db, "ana", "bea", "carl");
});

const names = (people: { username: string }[]) => people.map((p) => p.username);

describe("follow", () => {
  it("is one-way, and doing it twice changes nothing", async () => {
    expect(await follow(db, "id-ana", "Bea")).toBe(true);
    expect(await follow(db, "id-ana", "bea")).toBe(true);
    expect(await getFollowCounts(db, "id-bea")).toEqual({ followers: 1, following: 0 });
    expect(await getFollowCounts(db, "id-ana")).toEqual({ followers: 0, following: 1 });
    expect(await isFollowing(db, "id-ana", "id-bea")).toBe(true);
    expect(await isFollowing(db, "id-bea", "id-ana")).toBe(false);
  });

  it("refuses oneself, unknown people and private profiles", async () => {
    await makePrivate(db, "carl");
    for (const name of ["ana", "nobody", "carl"]) {
      expect(await follow(db, "id-ana", name)).toBe(false);
    }
    expect((await getFollowCounts(db, "id-ana")).following).toBe(0);
  });

  it("can be undone, also once the profile is private", async () => {
    await follow(db, "id-ana", "bea");
    await follow(db, "id-carl", "bea");
    await makePrivate(db, "bea");
    await unfollow(db, "id-ana", "BEA");
    await unfollow(db, "id-ana", "nobody");
    expect(await isFollowing(db, "id-ana", "id-bea")).toBe(false);
    expect(await isFollowing(db, "id-carl", "id-bea")).toBe(true);
  });

  it("goes away with either account", async () => {
    await follow(db, "id-ana", "bea");
    await follow(db, "id-bea", "carl");
    await db.delete(user).where(eq(user.id, "id-bea"));
    expect(await getFollowCounts(db, "id-ana")).toEqual({ followers: 0, following: 0 });
    expect(await getFollowCounts(db, "id-carl")).toEqual({ followers: 0, following: 0 });
  });
});

describe("getFollowing", () => {
  it("lists people by name, saying who is private", async () => {
    await follow(db, "id-ana", "carl");
    await follow(db, "id-ana", "bea");
    await makePrivate(db, "carl");
    expect(await getFollowing(db, "id-ana")).toEqual([
      { username: "bea", isPublic: true },
      { username: "carl", isPublic: false },
    ]);
  });
});

describe("searchProfiles", () => {
  it("finds public profiles by any part of the name, the closest first", async () => {
    await addPeople(db, "mariana", "ana_maria", "banana");
    expect(names(await searchProfiles(db, " ANA "))).toEqual(["ana", "ana_maria", "banana", "mariana"]);
    await makePrivate(db, "banana");
    expect(names(await searchProfiles(db, "ana"))).not.toContain("banana");
  });

  it("takes % and _ literally, and needs 2 characters", async () => {
    await addPeople(db, "x_y", "xzy");
    expect(names(await searchProfiles(db, "x_y"))).toEqual(["x_y"]);
    expect(await searchProfiles(db, "%%")).toEqual([]);
    expect(await searchProfiles(db, "a")).toEqual([]);
  });
});

describe("removeFollower", () => {
  it("takes one follower away and leaves who they follow back", async () => {
    await follow(db, "id-bea", "ana");
    await follow(db, "id-carl", "ana");
    await follow(db, "id-ana", "bea");
    expect(names(await getFollowers(db, "id-ana"))).toEqual(["bea", "carl"]);
    await removeFollower(db, "id-ana", "bea");
    expect(names(await getFollowers(db, "id-ana"))).toEqual(["carl"]);
    expect(names(await getFollowing(db, "id-ana"))).toEqual(["bea"]);
  });
});

it("null bytes find nobody instead of failing", async () => {
  expect(await searchProfiles(db, "\0\0be")).toEqual([{ username: "bea" }]);
  expect(await follow(db, "id-ana", "be\0a")).toBe(false);
});
