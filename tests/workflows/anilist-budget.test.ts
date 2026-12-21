import { describe, expect, it, vi } from "vitest";
import { RetryableError } from "workflow";
import { AniListRateLimitedError, AniListUnavailableError } from "@/server/anilist/client";
import { withAniList } from "@/workflows/anilist-budget";

describe("withAniList", () => {
  it("returns the call's value", async () => {
    vi.stubEnv("ANILIST_MOCK", "1");
    expect((await withAniList((client) => client.getMedia(154587)))?.id).toBe(154587);
    vi.unstubAllEnvs();
  });

  it("asks for a retry after AniList's own wait when rate-limited", async () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] });
    const error = await withAniList(() => Promise.reject(new AniListRateLimitedError(7000))).catch(
      (e: unknown) => e,
    );
    vi.useRealTimers();
    expect(error).toBeInstanceOf(RetryableError);
    expect((error as RetryableError).retryAfter).toEqual(new Date(7000));
  });

  it("passes other errors through", async () => {
    const down = new AniListUnavailableError("down");
    await expect(withAniList(() => Promise.reject(down))).rejects.toBe(down);
  });
});
