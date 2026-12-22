import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followAction, removeFollowerAction, unfollowAction } from "@/app/feed/actions";
import { type Db, setDb } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { getFollowing } from "@/server/social/follows";
import { addPeople } from "../helpers/people";

const session = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("@/server/auth/session", () => {
  class UnauthorizedError extends Error {}
  return {
    UnauthorizedError,
    requireUserId: async () => {
      if (!session.userId) throw new UnauthorizedError();
      return session.userId;
    },
  };
});
// Only works inside a Next.js request.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  setDb(db);
  await addPeople(db, "ana", "bea");
  session.userId = "id-ana";
});

afterEach(() => setDb(undefined));

describe("follow actions", () => {
  it("follow and unfollow as the signed-in user", async () => {
    expect(await followAction("bea")).toEqual({ ok: true });
    expect(await getFollowing(db, "id-ana")).toHaveLength(1);
    expect(await getFollowing(db, "id-bea")).toHaveLength(0);
    expect(await unfollowAction("bea")).toEqual({ ok: true });
    expect(await getFollowing(db, "id-ana")).toHaveLength(0);
  });

  it("remove a follower of the signed-in user", async () => {
    await followAction("bea");
    session.userId = "id-bea";
    expect(await removeFollowerAction("ana")).toEqual({ ok: true });
    expect(await getFollowing(db, "id-ana")).toHaveLength(0);
  });

  it("report every failure as a code", async () => {
    expect(await followAction("nobody")).toEqual({ ok: false, error: "not_found" });
    expect(await followAction({ evil: 1 } as never)).toEqual({ ok: false, error: "invalid" });
    session.userId = null;
    expect(await followAction("bea")).toEqual({ ok: false, error: "unauthorized" });
    expect(await unfollowAction("bea")).toEqual({ ok: false, error: "unauthorized" });
  });
});
