import type { ListStatus } from "@/db/schema";

export interface EntryState {
  status: ListStatus;
  progress: number;
  scoreX10: number | null;
}

export type EntryChange =
  | { type: "increment" }
  | { type: "status"; status: ListStatus }
  | { type: "score"; score: string };

/** The client's guess at what the server will save, shown until it answers. */
export function applyChange(
  state: EntryState,
  change: EntryChange,
  episodes: number | null,
): EntryState {
  switch (change.type) {
    case "increment": {
      const progress = episodes === null ? state.progress + 1 : Math.min(state.progress + 1, episodes);
      const status =
        episodes !== null && progress >= episodes
          ? "completed"
          : state.status === "planning"
            ? "watching"
            : state.status;
      return { ...state, progress, status };
    }
    case "status": {
      const completes = change.status === "completed" && episodes !== null;
      return { ...state, status: change.status, progress: completes ? episodes : state.progress };
    }
    case "score":
      return { ...state, scoreX10: change.score === "" ? null : Math.round(Number(change.score) * 10) };
  }
}
