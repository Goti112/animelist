import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import type { Db } from "@/db/client";
import { anime, listEntries, profiles, user } from "@/db/schema";

let db: Db;
let animeId: number;

async function addUser(id: string) {
  await db.insert(user).values({ id, name: id, email: `${id}@test.dev` });
}

beforeEach(async () => {
  db = await createTestDb();
  await addUser("u1");
  const [row] = await db
    .insert(anime)
    .values({ anilistId: 1, titleRomaji: "Test", syncedAt: new Date() })
    .returning();
  animeId = row.id;
});

describe("list_entries constraints", () => {
  it("rejects a duplicate (userId, animeId) entry", async () => {
    await db.insert(listEntries).values({ userId: "u1", animeId, status: "planning" });
    await expect(
      db.insert(listEntries).values({ userId: "u1", animeId, status: "watching" }),
    ).rejects.toThrow();
  });

  it("rejects scoreX10 = 73 and 110, accepts 75 and 100", async () => {
    const insert = (scoreX10: number, uid: string) =>
      db.insert(listEntries).values({ userId: uid, animeId, status: "completed", scoreX10 });
    await expect(insert(73, "u1")).rejects.toThrow();
    await expect(insert(110, "u1")).rejects.toThrow();
    await expect(insert(75, "u1")).resolves.toBeDefined();
    await addUser("u2");
    await expect(insert(100, "u2")).resolves.toBeDefined();
  });
});

describe("user deletion", () => {
  it("cascades to profile and entries", async () => {
    await db.insert(profiles).values({ userId: "u1", username: "u1" });
    await db.insert(listEntries).values({ userId: "u1", animeId, status: "planning" });
    await db.delete(user).where(eq(user.id, "u1"));
    expect(await db.select().from(profiles)).toHaveLength(0);
    expect(await db.select().from(listEntries)).toHaveLength(0);
  });
});
