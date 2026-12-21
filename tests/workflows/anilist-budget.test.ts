import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getStepMetadata, RetryableError } from "workflow";
import { AniListRateLimitedError, AniListUnavailableError } from "@/server/anilist/client";
import { MalUnavailableError } from "@/server/mal/client";
import { withAniList } from "@/workflows/anilist-budget";
import { retryOutage } from "@/workflows/retry";

// Only works inside a running step.
vi.mock("workflow", async (original) => ({
  ...(await original<typeof import("workflow")>()),
  getStepMetadata: vi.fn(),
}));

const onAttempt = (attempt: number) =>
  vi.mocked(getStepMetadata).mockReturnValue({ attempt } as ReturnType<typeof getStepMetadata>);

beforeEach(() => {
  vi.useFakeTimers({ now: 0, toFake: ["Date"] });
  onAttempt(1);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const waitOf = (error: unknown) => {
  const retry = retryOutage(error);
  expect(retry).toBeInstanceOf(RetryableError);
  return (retry as RetryableError).retryAfter.getTime();
};

describe("retryOutage", () => {
  it("waits longer after each failed attempt", () => {
    const waits = [1, 2, 3, 4, 9].map((attempt) => {
      onAttempt(attempt);
      return waitOf(new AniListUnavailableError("down"));
    });
    expect(waits).toEqual([5_000, 15_000, 60_000, 120_000, 120_000]);
  });

  it("waits what the source asks for, up to five minutes", () => {
    expect(waitOf(new AniListRateLimitedError(7000))).toBe(7000);
    expect(waitOf(new MalUnavailableError("busy", { retryAfterMs: 9000 }))).toBe(9000);
    expect(waitOf(new AniListRateLimitedError(3_600_000))).toBe(300_000);
  });

  it("leaves other errors as they are", () => {
    const bug = new TypeError("bug");
    expect(retryOutage(bug)).toBe(bug);
  });
});

describe("withAniList", () => {
  it("returns the call's value", async () => {
    vi.stubEnv("ANILIST_MOCK", "1");
    expect((await withAniList((client) => client.getMedia(154587)))?.id).toBe(154587);
  });

  it("asks for a later retry when AniList is down", async () => {
    const down = new AniListUnavailableError("down");
    await expect(withAniList(() => Promise.reject(down))).rejects.toBeInstanceOf(RetryableError);
  });
});
