"use client";

import { useOptimistic } from "react";
import { incrementAction, removeAction, setScoreAction, setStatusAction } from "@/app/list/actions";
import type { ListStatus } from "@/db/schema";
import { LIST_STATUSES, STATUS_LABELS } from "@/lib/list-status";
import { applyChange, type EntryChange, type EntryState } from "./optimistic";
import { ScorePicker } from "./ScorePicker";
import { ErrorToast, useSave } from "./useSave";

export function EntryControls({
  animeId,
  episodes,
  entry,
  removable = false,
}: {
  animeId: number;
  episodes: number | null;
  entry: EntryState;
  removable?: boolean;
}) {
  const [shown, apply] = useOptimistic(entry, (state, change: EntryChange) =>
    applyChange(state, change, episodes),
  );
  const { save, error } = useSave();

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex items-center gap-2">
        <span className="tabular-nums">
          {shown.progress} / {episodes ?? "?"}
        </span>
        <button
          type="button"
          onClick={() => save(() => incrementAction(animeId), () => apply({ type: "increment" }))}
          className="rounded-md border px-2 py-1 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          +1
        </button>
      </span>
      <select
        aria-label="Status"
        value={shown.status}
        onChange={(e) => {
          const status = e.target.value as ListStatus;
          save(() => setStatusAction(animeId, status), () => apply({ type: "status", status }));
        }}
        className="rounded-md border bg-background px-2 py-1 text-sm"
      >
        {LIST_STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_LABELS[status]}
          </option>
        ))}
      </select>
      <ScorePicker
        scoreX10={shown.scoreX10}
        onChange={(score) =>
          save(() => setScoreAction(animeId, score), () => apply({ type: "score", score }))
        }
      />
      {removable && (
        <button
          type="button"
          onClick={() => save(() => removeAction(animeId))}
          className="text-sm text-zinc-500 underline"
        >
          Remove
        </button>
      )}
      <ErrorToast message={error} />
    </div>
  );
}
