import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveFavoritesAction, setVisibilityAction } from "@/app/u/[username]/actions";
import { type Db, setDb } from "@/db/client";
import { listEntries } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { addToList } from "@/server/list/service";
import { createProfile, getProfileByUserId } from "@/server/profiles/service";
import { addAnime, addUser } from "../helpers/seed";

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
let animeId: number;

beforeEach(async () => {
  db = await createTestDb();
  setDb(db);
  animeId = await addAnime(db, 12);
  for (const id of ["a", "b"]) {
    await addUser(db, id);
    await createProfile(db, id, `user_${id}`);
    await addToList(db, id, animeId);
  }
  session.userId = "a";
});

afterEach(() => setDb(undefined));

const isPublic = async (userId: string) => (await getProfileByUserId(db, userId))?.isPublic;
const position = async (userId: string) => {
  const [row] = await db.select().from(listEntries).where(eq(listEntries.userId, userId));
  return row.favoritePosition;
};

describe("profile actions", () => {
  it("reject signed-out visitors", async () => {
    session.userId = null;
    const unauthorized = { ok: false, error: "unauthorized" };
    expect(await setVisibilityAction(false)).toEqual(unauthorized);
    expect(await saveFavoritesAction([animeId])).toEqual(unauthorized);
    expect(await isPublic("a")).toBe(true);
    expect(await position("a")).toBeNull();
  });

  it("change only the caller's profile", async () => {
    expect(await setVisibilityAction(false)).toEqual({ ok: true });
    expect(await isPublic("a")).toBe(false);
    expect(await isPublic("b")).toBe(true);
    expect(await setVisibilityAction(true)).toEqual({ ok: true });
    expect(await isPublic("a")).toBe(true);
  });

  it("change only the caller's favourites", async () => {
    expect(await saveFavoritesAction([animeId])).toEqual({ ok: true });
    expect(await position("a")).toBe(1);
    expect(await position("b")).toBeNull();
  });

  it("reject anything malformed", async () => {
    const invalid = { ok: false, error: "invalid" };
    for (const value of ["false", null, undefined, 0]) {
      expect(await setVisibilityAction(value as never)).toEqual(invalid);
    }
    for (const ids of [null, animeId, [1.5], ["1"], [1e12], [animeId, animeId], [999_999]]) {
      expect(await saveFavoritesAction(ids as never)).toEqual(invalid);
    }
    expect(await isPublic("a")).toBe(true);
    expect(await position("a")).toBeNull();
  });

  it("report a user without a profile", async () => {
    await addUser(db, "c");
    session.userId = "c";
    expect(await setVisibilityAction(false)).toEqual({ ok: false, error: "not_found" });
  });

  it("report unexpected failures instead of throwing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    setDb({} as Db);
    expect(await setVisibilityAction(false)).toEqual({ ok: false, error: "unexpected" });
    expect(await saveFavoritesAction([animeId])).toEqual({ ok: false, error: "unexpected" });
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});
