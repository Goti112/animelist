import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { exportList } from "@/server/list/export";
import { addPeople, addShow, list } from "../helpers/people";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await addPeople(db, "ana", "bea");
});

describe("exportList", () => {
  it("has everything the user entered, by title, and nobody else's", async () => {
    const show = await addShow(db, "Bleach", { malId: 269, isAdult: false });
    await list(db, "ana", show, { progress: 5, scoreX10: 85, musicX10: 90, startedAt: "2026-01-02" });
    await list(db, "ana", await addShow(db, "Akira", { isAdult: true }), { status: "planning" });
    await list(db, "bea", await addShow(db, "Other"));
    const exported = await exportList(db, "id-ana");
    expect(exported.map((e) => e.title)).toEqual(["Akira", "Bleach"]);
    expect(exported[1]).toEqual({
      title: "Bleach",
      anilistId: expect.any(Number),
      malId: 269,
      status: "completed",
      progress: 5,
      score: 8.5,
      scores: { story: null, animation: null, music: 9, characters: null },
      favorite: null,
      startedAt: "2026-01-02",
      finishedAt: null,
    });
  });
});
