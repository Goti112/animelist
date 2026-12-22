"use client";

import { useCallback, useId, useState } from "react";

/**
 * Saves on leaving the field: a date being typed passes through others on its way.
 */
export function DateField({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  /** YYYY-MM-DD */
  value: string | null;
  min?: string;
  max?: string;
  onCommit: (value: string | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  // Runs on load and with every new `value`, which replaces what the field had: a date left
  // before the scripts loaded was never saved, and must not look as if it was. One still being
  // typed stays, as leaving the field will save it.
  const reset = useCallback(
    (input: HTMLInputElement) => {
      if (input !== document.activeElement) input.value = value ?? "";
      return () => setError(null);
    },
    [value],
  );

  function leave({ value: typed, validity }: HTMLInputElement) {
    // Half a date counts as empty, but must not clear the one there was.
    const unfinished = validity.badInput;
    const changed = unfinished || typed !== (value ?? "");
    const problem = !changed
      ? null
      : unfinished
        ? "That date isn't complete."
        : min && validity.rangeUnderflow
          ? "That is before the start."
          : max && validity.rangeOverflow
            ? "That is after the end."
            : !validity.valid
              ? "That date can't be right."
              : null;
    setError(problem);
    if (changed && !problem) onCommit(typed || null);
  }

  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="flex flex-col gap-1 text-muted">
        {label}
        <input
          ref={reset}
          type="date"
          defaultValue={value ?? ""}
          min={min ?? "1960-01-01"}
          max={max ?? "2199-12-31"}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          onBlur={(e) => leave(e.target)}
          className="field field-sm text-ink aria-invalid:border-danger"
        />
      </label>
      {error && (
        <p id={errorId} role="alert" className="font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
