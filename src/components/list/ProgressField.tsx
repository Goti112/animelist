"use client";

import { useState } from "react";

/** Reads "3 / 12"; pressing it turns the 3 into a field, to jump to an episode or go back. */
export function ProgressField({
  progress,
  episodes,
  onChange,
}: {
  progress: number;
  episodes: number | null;
  onChange: (progress: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const total = episodes ?? "?";

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        title="Set the episode"
        className="min-h-8 rounded px-1 tabular-nums decoration-dotted underline-offset-4 hover:underline"
      >
        <span className="font-semibold">{progress}</span> / {total}
      </button>
    );
  }

  function finish(value: string) {
    setEditing(false);
    const next = Number(value);
    if (value !== "" && Number.isInteger(next) && next >= 0 && next !== progress) onChange(next);
  }

  return (
    <span className="flex items-center gap-1 tabular-nums">
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={episodes ?? undefined}
        defaultValue={progress}
        autoFocus
        aria-label="Episodes watched"
        onFocus={(e) => e.target.select()}
        onBlur={(e) => finish(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(e.currentTarget.value);
          if (e.key === "Escape") setEditing(false);
        }}
        className="field field-sm w-16"
      />
      / {total}
    </span>
  );
}
