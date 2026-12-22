import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { compareWith } from "@/server/social/compare";
import { compatibility } from "@/server/social/compatibility";
import { addPeople, addShow, list, makePrivate } from "../helpers/people";

describe("compatibility", () => {
  const pairs = (mine: number[], theirs: number[]) => mine.map((m, i) => [m, theirs[i]] as const);

  it("goes from opposite to identical tastes", () => {
    const up = [60, 70, 80, 90, 100];
    expect(compatibility(pairs(up, up))).toBe(100);
    // The same taste, stricter: what counts is what each prefers.
    expect(compatibility(pairs(up, [20, 30, 40, 50, 60]))).toBe(100);
    expect(compatibility(pairs(up, [...up].reverse()))).toBe(0);
    expect(compatibility(pairs(up, [80, 60, 100, 60, 80]))).toBe(50);
  });

  it("needs 5 shows", () => {
    expect(compatibility(pairs([60, 70, 80, 90], [60, 70, 80, 90]))).toBeNull();
    expect(compatibility([])).toBeNull();
  });

  it("falls back to how close the scores are when someone always gives the same", () => {
    const eights = [80, 80, 80, 80, 80];
    expect(compatibility(pairs(eights, eights))).toBe(100);
    expect(compatibility(pairs(eights, [70, 80, 90, 80, 80]))).toBe(96);
    expect(compatibility(pairs([10, 10, 10, 10, 10], [100, 100, 100, 100, 100]))).toBe(0);
  });
});

describe("compareWith", () => {
  let db: Db;

  beforeEach(async () => {
    db = await createTestDb();
    await addPeople(db, "ana", "bea");
  });

  const compare = (username = "bea", viewerId = "id-ana") =>
    compareWith(db, { username, viewerId });

  async function visible() {
    const result = await compare();
    if (result?.kind !== "visible") throw new Error("not visible");
    return result;
  }

  /** A show with ana's and bea's scores; null puts it on the list without one. */
  async function both(title: string, mine: number | null, theirs: number | null, extra = {}) {
    const id = await addShow(db, title, extra);
    await list(db, "ana", id, { scoreX10: mine });
    await list(db, "bea", id, { scoreX10: theirs });
  }

  const titles = (shows: { titleRomaji: string }[]) => shows.map((s) => s.titleRomaji);

  it("compares the shows both scored and says where they differ most", async () => {
    await both("A", 60, 60);
    await both("B", 70, 75);
    await both("C", 80, 80);
    await both("D", 90, 90);
    await both("E", 100, 50);
    await both("Unscored", 100, null);
    await both("Adult", 10, 100, { isAdult: true });
    const result = await visible();
    expect(result).toMatchObject({ username: "bea", shared: 6, scored: 5 });
    expect(result.percent).toBeGreaterThan(0);
    expect(result.percent).toBeLessThan(100);
    expect(result.differences[0]).toMatchObject({ titleRomaji: "E", mineX10: 100, theirsX10: 50 });
    expect(titles(result.differences)).toEqual(["E", "B"]);
    expect(titles(result.lovedByBoth)).toEqual(["D", "C"]);
  });

  it("recommends what they loved and I have not seen", async () => {
    const add = async (title: string, scoreX10: number | null, extra = {}) => {
      const id = await addShow(db, title, extra);
      await list(db, "bea", id, { scoreX10 });
      return id;
    };
    await add("Nine", 90);
    await add("Ten", 100);
    await add("Fine", 75);
    await add("Unscored", null);
    await add("Adult", 100, { isAdult: true });
    await list(db, "ana", await add("Planned", 80), { status: "planning" });
    await list(db, "ana", await add("Dropped", 100), { status: "dropped" });
    expect(titles((await visible()).recommendations)).toEqual(["Ten", "Nine", "Planned"]);
  });

  it("recommends 12 at most", async () => {
    for (let i = 0; i < 13; i++) await list(db, "bea", await addShow(db, `S${i}`), { scoreX10: 90 });
    expect((await visible()).recommendations).toHaveLength(12);
  });

  it("handles two empty lists", async () => {
    expect(await visible()).toEqual({
      kind: "visible",
      username: "bea",
      percent: null,
      shared: 0,
      scored: 0,
      lovedByBoth: [],
      differences: [],
      recommendations: [],
    });
  });

  it("respects private profiles, and does not compare someone with themselves", async () => {
    expect(await compare("ana")).toEqual({ kind: "self", username: "ana" });
    expect(await compare("nobody")).toBeNull();
    await makePrivate(db, "bea");
    expect(await compare()).toEqual({ kind: "private", username: "bea" });
  });
});
