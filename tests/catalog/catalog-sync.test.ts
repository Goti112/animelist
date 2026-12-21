import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { start } from "workflow/api";
import { GET } from "@/app/api/cron/sync-catalog/route";
import { catalogSyncWorkflow, catalogYears } from "@/workflows/catalog";

vi.mock("workflow/api", () => ({ start: vi.fn() }));

describe("catalogYears", () => {
  const now = new Date("2026-12-21T00:00:00Z");

  it("covers last year to next year when recent", () => {
    expect(catalogYears("recent", now)).toEqual([2025, 2026, 2027]);
  });

  it("covers every year of anime when full", () => {
    const years = catalogYears("full", now);
    expect([years[0], years.at(-1), years.length]).toEqual([1917, 2028, 112]);
  });
});

describe("GET /api/cron/sync-catalog", () => {
  const SECRET = "test-cron-secret-123";
  const call = (query: string, authorization = `Bearer ${SECRET}`) =>
    GET(new Request(`http://localhost/api/cron/sync-catalog${query}`, { headers: { authorization } }));

  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.mocked(start)
      .mockReset()
      .mockResolvedValue({ runId: "run-1" } as never);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("rejects requests without the secret and unknown scopes", async () => {
    expect((await call("", "Bearer wrong")).status).toBe(401);
    expect((await call("?scope=all")).status).toBe(400);
    expect(start).not.toHaveBeenCalled();
  });

  it.each([
    ["", "recent"],
    ["?scope=recent", "recent"],
    ["?scope=full", "full"],
  ])("with %j starts a %s sync", async (query, scope) => {
    const response = await call(query);
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ runId: "run-1" });
    expect(start).toHaveBeenCalledExactlyOnceWith(catalogSyncWorkflow, [scope]);
  });
});
