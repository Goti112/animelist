import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { start } from "workflow/api";
import type { Db } from "@/db/client";
import { anime } from "@/db/schema";
import { catalogSyncWorkflow, catalogYearWorkflow } from "@/workflows/catalog";
import { openWorkflowDb, serverUrl } from "../helpers/workflow-db";

describe.skipIf(!serverUrl)("catalog preload", () => {
  let db: Db;
  let drop: () => Promise<void>;

  beforeAll(async () => {
    ({ db, drop } = await openWorkflowDb());
  });

  afterAll(() => drop?.());

  it("stores a year once however often it runs", async () => {
    for (let i = 0; i < 2; i++) {
      expect(await (await start(catalogYearWorkflow, [2023])).returnValue).toBe(1);
    }
    expect((await db.select().from(anime)).map((a) => a.anilistId)).toEqual([154587]);
  });

  it("runs every year of the scope", async () => {
    const run = await start(catalogSyncWorkflow, ["recent"]);
    expect(await run.returnValue).toEqual({ years: 3, upserted: 0, failedYears: [] });
  });
});
