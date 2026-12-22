"use client";

import { useId, useState } from "react";
import {
  incrementAction,
  type ActionResult,
  type EntryDate,
  removeAction,
  setCategoryScoreAction,
  setDateAction,
  setProgressAction,
  setScoreAction,
  setStatusAction,
} from "@/app/list/actions";
import { CommitSelect } from "@/components/ui/CommitSelect";
import type { ListStatus } from "@/db/schema";
import { LIST_STATUSES, STATUS_LABELS } from "@/lib/list-status";
import { CATEGORY_LABELS, SCORE_CATEGORIES } from "@/lib/scores";
import { DateField } from "./DateField";
import { EpisodeStrip } from "./EpisodeStrip";
import { applyChange, type EntryChange, type EntryState, toEntryState } from "./optimistic";
import { ProgressField } from "./ProgressField";
import { ScorePicker } from "./ScorePicker";
import { ErrorToast, useSave } from "./useSave";

export function EntryControls({
  animeId,
  episodes,
  entry,
  dates,
  removable = false,
}: {
  animeId: number;
  episodes: number | null;
  entry: EntryState;
  /** Shown, and can be changed, when given. */
  dates?: Record<EntryDate, string | null>;
  removable?: boolean;
}) {
  const { save, error } = useSave();
  /** What the last save answered, which can come before the page has the new entry. */
  const [answer, setAnswer] = useState<EntryState | null>(null);
  const [unsaved, setUnsaved] = useState<EntryChange[]>([]);
  const saved = answer && answer.savedAt >= entry.savedAt ? answer : entry;
  const shown = unsaved.reduce((state, change) => applyChange(state, change, episodes), saved);

  /** Shows `change` at once; if it cannot be saved, it goes away. */
  async function commit(change: EntryChange, action: () => Promise<ActionResult>) {
    setUnsaved((changes) => [...changes, change]);
    const result = await save(action);
    setUnsaved((changes) => changes.filter((one) => one !== change));
    if (result?.ok && result.entry) setAnswer(toEntryState(result.entry));
  }

  const [detailed, setDetailed] = useState(false);
  /** Null until asked for the first time, so that nothing takes the focus on load. */
  const [removing, setRemoving] = useState<boolean | null>(null);
  const categoriesId = useId();
  const rated = SCORE_CATEGORIES.filter((category) => shown.categories[category] !== null).length;
  const finished = episodes !== null && shown.progress >= episodes;

  return (
    <div className="flex w-full flex-col gap-2.5">
      <EpisodeStrip progress={shown.progress} episodes={episodes} />
      <div className="flex flex-wrap items-center gap-2 text-[0.9375rem]">
        <button
          type="button"
          disabled={finished}
          onClick={() => commit({ type: "increment" }, () => incrementAction(animeId))}
          className="btn btn-mark btn-sm min-w-12"
        >
          +1
        </button>
        <ProgressField
          progress={shown.progress}
          episodes={episodes}
          onChange={(progress) =>
            commit({ type: "progress", progress }, () => setProgressAction(animeId, progress))
          }
        />
        <button
          type="button"
          aria-expanded={detailed}
          aria-controls={categoriesId}
          onClick={() => setDetailed(!detailed)}
          className="btn btn-sm font-medium max-sm:ml-auto sm:order-last"
        >
          More scores
          {rated > 0 && <span className="tabular-nums text-muted">{rated}/4</span>}
        </button>
        <span className="flex items-center gap-2 max-sm:w-full sm:ml-auto">
          <CommitSelect
            aria-label="Status"
            value={shown.status}
            onCommit={(value) => {
              const status = value as ListStatus;
              commit({ type: "status", status }, () => setStatusAction(animeId, status));
            }}
            className="field field-sm"
          >
            {LIST_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </CommitSelect>
          <ScorePicker
            scoreX10={shown.scoreX10}
            onChange={(score) =>
              commit({ type: "score", score }, () => setScoreAction(animeId, score))
            }
          />
        </span>
      </div>
      {detailed && (
        <div id={categoriesId} className="flex flex-wrap items-end gap-3 rounded-md bg-paper p-3">
          {SCORE_CATEGORIES.map((category) => (
            <div key={category} className="flex flex-col gap-1 text-sm">
              <span aria-hidden className="text-muted">
                {CATEGORY_LABELS[category]}
              </span>
              <ScorePicker
                label={CATEGORY_LABELS[category]}
                scoreX10={shown.categories[category]}
                onChange={(score) =>
                  commit({ type: "category", category, score }, () =>
                    setCategoryScoreAction(animeId, category, score),
                  )
                }
              />
            </div>
          ))}
        </div>
      )}
      {dates && (
        <div className="flex flex-wrap gap-3">
          <DateField
            key={`started ${dates.startedAt}`}
            label="Started"
            value={dates.startedAt}
            max={dates.finishedAt ?? undefined}
            onCommit={(date) => save(() => setDateAction(animeId, "startedAt", date))}
          />
          <DateField
            key={`finished ${dates.finishedAt}`}
            label="Finished"
            value={dates.finishedAt}
            min={dates.startedAt ?? undefined}
            onCommit={(date) => save(() => setDateAction(animeId, "finishedAt", date))}
          />
        </div>
      )}
      {removable &&
        (removing ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Remove it, with its progress and scores?</span>
            <button
              type="button"
              onClick={() => save(() => removeAction(animeId))}
              className="btn btn-sm border-danger text-danger"
            >
              Remove
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => setRemoving(false)}
              className="btn btn-sm"
            >
              Keep it
            </button>
          </div>
        ) : (
          <button
            type="button"
            autoFocus={removing === false}
            onClick={() => setRemoving(true)}
            className="w-fit text-sm text-muted text-link"
          >
            Remove from my list
          </button>
        ))}
      <ErrorToast message={error} />
    </div>
  );
}
