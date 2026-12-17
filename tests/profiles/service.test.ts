import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { user } from "@/db/schema";
import {
  createProfile,
  getProfileByUserId,
  getProfileByUsername,
} from "@/server/profiles/service";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  for (const id of ["a", "b"]) {
    await db.insert(user).values({ id, name: id, email: `${id}@test.dev` });
  }
});

describe("createProfile", () => {
  it("stores the username lowercased", async () => {
    expect(await createProfile(db, "a", "Miquel")).toEqual({ ok: true });
    expect((await getProfileByUserId(db, "a"))?.username).toBe("miquel");
  });

  it("rejects a name taken with different casing", async () => {
    await createProfile(db, "a", "miquel");
    expect(await createProfile(db, "b", "MIQUEL")).toEqual({ ok: false, reason: "taken" });
  });

  it("passes validation failures through", async () => {
    expect(await createProfile(db, "a", "x")).toEqual({ ok: false, reason: "length" });
  });

  it("looks profiles up by username case-insensitively", async () => {
    await createProfile(db, "a", "miquel");
    expect((await getProfileByUsername(db, "MiQuEl"))?.userId).toBe("a");
  });
});
