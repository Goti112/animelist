import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { start } from "workflow/api";
import type { Db } from "@/db/client";
import { anime } from "@/db/schema";
import { seasonSyncWorkflow } from "@/workflows/season";
import { serverUrl, openWorkflowDb } from "../helpers/workflow-db";

describe.skipIf(!serverUrl)("seasonSyncWorkflow", () => {
  let db: Db;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ db, drop } = await openWorkflowDb());
  });

  afterAll(() => drop?.());

  it("stores the season and whatever else is airing", async () => {
    const run = await start(seasonSyncWorkflow, ["FALL", 2023]);
    expect(await run.returnValue).toEqual({ upserted: 2 });
    expect((await db.select().from(anime)).map((a) => a.anilistId).sort()).toEqual([154587, 21]);
  });
});
