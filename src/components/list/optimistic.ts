import type { ListEntry, ListStatus } from "@/db/schema";
import type { ScoreCategory } from "@/lib/scores";

export interface EntryState {
  status: ListStatus;
  progress: number;
  /** Where it was when completed by hand; leaving "completed" goes back there. */
  progressBeforeCompleted: number | null;
  scoreX10: number | null;
  categories: Record<ScoreCategory, number | null>;
  /** When the server last changed it, in milliseconds. */
  savedAt: number;
}

export type EntryChange =
  | { type: "increment" }
  | { type: "progress"; progress: number }
  | { type: "status"; status: ListStatus }
  | { type: "score"; score: string }
  | { type: "category"; category: ScoreCategory; score: string };

export function toEntryState(entry: ListEntry): EntryState {
  return {
    status: entry.status,
    progress: entry.progress,
    progressBeforeCompleted: entry.progressBeforeCompleted,
    scoreX10: entry.scoreX10,
    categories: {
      story: entry.storyX10,
      animation: entry.animationX10,
      music: entry.musicX10,
      characters: entry.charactersX10,
    },
    savedAt: entry.updatedAt.getTime(),
  };
}

const parseX10 = (score: string) => (score === "" ? null : Math.round(Number(score) * 10));

/** The client's guess at what the server will save, shown until it answers. */
export function applyChange(
  state: EntryState,
  change: EntryChange,
  episodes: number | null,
): EntryState {
  switch (change.type) {
    case "increment":
    case "progress": {
      const next = change.type === "increment" ? state.progress + 1 : change.progress;
      const progress = episodes === null ? next : Math.min(next, episodes);
      const completes = episodes !== null && progress >= episodes;
      const starts = state.status === "planning" && progress > 0;
      const reopens =
        change.type === "progress" && state.status === "completed" && episodes !== null;
      const status = completes ? "completed" : starts || reopens ? "watching" : state.status;
      return { ...state, progress, progressBeforeCompleted: null, status };
    }
    case "status": {
      const { status } = change;
      const wasCompleted = state.status === "completed";
      if (status === "completed") {
        if (episodes === null) return { ...state, status };
        const before = wasCompleted ? state.progressBeforeCompleted : state.progress;
        return { ...state, status, progress: episodes, progressBeforeCompleted: before };
      }
      const before = wasCompleted ? state.progressBeforeCompleted : null;
      return { ...state, status, progress: before ?? state.progress, progressBeforeCompleted: null };
    }
    case "score":
      return { ...state, scoreX10: parseX10(change.score) };
    case "category":
      return {
        ...state,
        categories: { ...state.categories, [change.category]: parseX10(change.score) },
      };
  }
}
