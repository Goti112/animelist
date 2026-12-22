"use client";

import { type ComponentProps, useRef, useState } from "react";

/** Keys that step through the options of a closed select, one change each. */
const STEPS = /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|.)$/;

/**
 * A select that reports a choice, not every option passed on the way to it: moving with the
 * keyboard waits for Enter or for leaving the field, and Escape goes back.
 */
export function CommitSelect({
  value,
  onCommit,
  ...props
}: { value: string; onCommit: (value: string) => void } & Omit<
  ComponentProps<"select">,
  "value" | "defaultValue" | "onChange" | "onBlur" | "onKeyDown" | "onPointerDown"
>) {
  const [draft, setDraft] = useState<string | null>(null);
  const stepping = useRef(false);

  function commit(next: string | null) {
    setDraft(null);
    if (next !== null && next !== value) onCommit(next);
  }

  return (
    <select
      {...props}
      value={draft ?? value}
      onPointerDown={() => {
        stepping.current = false;
      }}
      onKeyDown={(e) => {
        stepping.current = STEPS.test(e.key) && e.key !== " " && !e.altKey;
        if (e.key === "Enter" && draft !== null) {
          e.preventDefault();
          commit(draft);
        }
        if (e.key === "Escape") setDraft(null);
      }}
      onChange={(e) => {
        if (stepping.current) setDraft(e.target.value);
        else commit(e.target.value);
      }}
      onBlur={() => commit(draft)}
    />
  );
}
