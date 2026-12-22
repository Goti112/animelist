import { describe, expect, it } from "vitest";
import { applyChange, type EntryState } from "@/components/list/optimistic";

const entry = (state: Partial<EntryState> = {}): EntryState => ({
  status: "watching",
  progress: 5,
  scoreX10: null,
  progressBeforeCompleted: null,
  savedAt: 0,
  categories: { story: null, animation: null, music: null, characters: null },
  ...state,
});

describe("applyChange mirrors the server rules", () => {
  it("adds an episode", () => {
    expect(applyChange(entry(), { type: "increment" }, 12)).toEqual(entry({ progress: 6 }));
  });

  it("completes on the last episode and never passes it", () => {
    const done = entry({ progress: 12, status: "completed" });
    expect(applyChange(entry({ progress: 11 }), { type: "increment" }, 12)).toEqual(done);
    expect(applyChange(done, { type: "increment" }, 12)).toEqual(done);
  });

  it("keeps counting when the episode count is unknown", () => {
    expect(applyChange(entry({ progress: 99 }), { type: "increment" }, null)).toEqual(
      entry({ progress: 100 }),
    );
  });

  it("starts a planned show", () => {
    const planned = entry({ status: "planning", progress: 0 });
    expect(applyChange(planned, { type: "increment" }, 12)).toEqual(entry({ progress: 1 }));
  });

  it("fills the progress when completing", () => {
    const completed = { type: "status", status: "completed" } as const;
    expect(applyChange(entry(), completed, 12).progress).toBe(12);
    expect(applyChange(entry(), completed, null).progress).toBe(5);
  });

  it("sets and clears the score", () => {
    expect(applyChange(entry(), { type: "score", score: "9.5" }, 12).scoreX10).toBe(95);
    expect(applyChange(entry({ scoreX10: 95 }), { type: "score", score: "" }, 12).scoreX10).toBe(
      null,
    );
  });

  it("sets the episode, reopening a completed show", () => {
    const done = entry({ progress: 12, status: "completed" });
    expect(applyChange(done, { type: "progress", progress: 11 }, 12)).toEqual(entry({ progress: 11 }));
    expect(applyChange(entry(), { type: "progress", progress: 99 }, 12)).toEqual(done);
    expect(applyChange(done, { type: "progress", progress: 11 }, null).status).toBe("completed");
  });

  it("sets one category and leaves the rest", () => {
    const rated = applyChange(entry(), { type: "category", category: "music", score: "7.5" }, 12);
    expect(rated).toEqual(entry({ categories: { ...entry().categories, music: 75 } }));
  });
});

it("completing and going back returns to the episode it was on", () => {
  const status = (status: "completed" | "paused") => ({ type: "status", status }) as const;
  const done = applyChange(entry({ progress: 3 }), status("completed"), 12);
  expect(done).toMatchObject({ progress: 12, progressBeforeCompleted: 3 });
  expect(applyChange(done, status("completed"), 12)).toEqual(done);
  expect(applyChange(done, status("paused"), 12)).toEqual(entry({ progress: 3, status: "paused" }));
  const moved = applyChange(done, { type: "progress", progress: 11 }, 12);
  expect(moved.progressBeforeCompleted).toBeNull();
});
