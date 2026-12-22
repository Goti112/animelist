import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addToListAction,
  incrementAction,
  removeAction,
  setCategoryScoreAction,
  setDateAction,
  setProgressAction,
  setScoreAction,
  setStatusAction,
} from "@/app/list/actions";
import { type Db, setDb } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { addToList, getEntriesFor, setScore } from "@/server/list/service";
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
  await addUser(db, "a");
  animeId = await addAnime(db, 12);
  session.userId = "a";
});

afterEach(() => setDb(undefined));

const stored = async () => (await getEntriesFor(db, "a", [animeId])).get(animeId);

describe("list actions", () => {
  it("reject signed-out visitors", async () => {
    session.userId = null;
    const unauthorized = { ok: false, error: "unauthorized" };
    expect(await incrementAction(animeId)).toEqual(unauthorized);
    expect(await addToListAction(animeId)).toEqual(unauthorized);
    expect(await setStatusAction(animeId, "paused")).toEqual(unauthorized);
    expect(await setScoreAction(animeId, 8)).toEqual(unauthorized);
    expect(await removeAction(animeId)).toEqual(unauthorized);
    expect(await stored()).toBeUndefined();
  });

  it("set a date, and refuse a wrong one or another column", async () => {
    await addToListAction(animeId);
    expect(await setDateAction(animeId, "startedAt", "2026-01-02")).toMatchObject({
      ok: true,
      entry: { startedAt: "2026-01-02" },
    });
    const invalid = { ok: false, error: "invalid" };
    expect(await setDateAction(animeId, "finishedAt", "2026-13-02")).toEqual(invalid);
    expect(await setDateAction(animeId, "createdAt" as never, "2026-01-02")).toEqual(invalid);
  });

  it("return the saved entry", async () => {
    expect(await addToListAction(animeId)).toMatchObject({
      ok: true,
      entry: { status: "planning" },
    });
    expect(await incrementAction(animeId)).toMatchObject({ ok: true, entry: { progress: 1 } });
    expect(await setStatusAction(animeId, "paused")).toMatchObject({
      ok: true,
      entry: { status: "paused" },
    });
    expect(await setScoreAction(animeId, "8.5")).toMatchObject({
      ok: true,
      entry: { scoreX10: 85 },
    });
    expect(await removeAction(animeId)).toEqual({ ok: true, entry: null });
    expect(await stored()).toBeUndefined();
  });

  it("reject an invalid score and keep the old one", async () => {
    await addToList(db, "a", animeId);
    await setScore(db, "a", animeId, 8);
    expect(await setScoreAction(animeId, 7.3)).toEqual({ ok: false, error: "invalid" });
    expect((await stored())?.scoreX10).toBe(80);
  });

  it("set the progress and the category scores", async () => {
    await addToList(db, "a", animeId, "watching");
    expect(await setProgressAction(animeId, 7)).toMatchObject({ ok: true, entry: { progress: 7 } });
    expect(await setCategoryScoreAction(animeId, "music", "9.5")).toMatchObject({
      ok: true,
      entry: { musicX10: 95, storyX10: null, scoreX10: null },
    });
    expect(await setCategoryScoreAction(animeId, "music", "")).toMatchObject({
      ok: true,
      entry: { musicX10: null },
    });
    const invalid = { ok: false, error: "invalid" };
    for (const n of [-1, 1.5, "7", null, NaN]) {
      expect(await setProgressAction(animeId, n as never)).toEqual(invalid);
    }
    expect(await setCategoryScoreAction(animeId, "userId" as never, "9")).toEqual(invalid);
    expect(await setCategoryScoreAction(animeId, "story", "11")).toEqual(invalid);
  });

  it("reject an unknown status", async () => {
    await addToList(db, "a", animeId);
    expect(await setStatusAction(animeId, "binge")).toEqual({ ok: false, error: "invalid" });
    expect(await addToListAction(animeId, "binge" as never)).toEqual({
      ok: false,
      error: "invalid",
    });
  });

  it.each([1.5, -1, 1e12, "1 OR 1=1", null])("reject anime id %j", async (id) => {
    expect(await incrementAction(id as number)).toEqual({ ok: false, error: "invalid" });
  });

  it("report shows that do not exist or are not on the list", async () => {
    const notFound = { ok: false, error: "not_found" };
    expect(await incrementAction(999_999)).toEqual(notFound);
    expect(await setScoreAction(animeId, 8)).toEqual(notFound);
  });

  it("report unexpected failures instead of throwing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    setDb({} as Db);
    expect(await incrementAction(animeId)).toEqual({ ok: false, error: "unexpected" });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
