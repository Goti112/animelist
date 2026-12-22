"use client";

import { useState } from "react";

type Mode = "reading" | "editing" | "left by key";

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
  const [mode, setMode] = useState<Mode>("reading");
  const total = episodes ?? "?";

  if (mode !== "editing") {
    return (
      <button
        type="button"
        // The field that had the focus is gone; whoever uses the keyboard goes on from here.
        autoFocus={mode === "left by key"}
        onClick={() => setMode("editing")}
        title="Set the episode"
        className="min-h-8 rounded px-1 tabular-nums decoration-dotted underline-offset-4 hover:underline"
      >
        <span className="font-semibold">{progress}</span> / {total}
      </button>
    );
  }

  function finish(value: string, next: Mode) {
    setMode(next);
    const episode = Number(value);
    if (value !== "" && Number.isInteger(episode) && episode >= 0 && episode !== progress) {
      onChange(episode);
    }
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
        onBlur={(e) => finish(e.target.value, "reading")}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            // Or the same key press would land on the button and open the field again.
            e.preventDefault();
            finish(e.currentTarget.value, "left by key");
          }
          if (e.key === "Escape") setMode("left by key");
        }}
        className="field field-sm w-16"
      />
      / {total}
    </span>
  );
}
