"use client";

import { useEffect, useState, useTransition } from "react";
import type { ActionError, ActionResult } from "@/app/list/actions";

const MESSAGES: Record<ActionError | "network", string> = {
  unauthorized: "Your session has ended. Sign in again to save changes.",
  invalid: "That value isn't allowed.",
  not_found: "That show is no longer on your list.",
  unexpected: "Couldn't save. Please try again.",
  network: "Couldn't save. Check your connection and try again.",
};

const warn = (e: BeforeUnloadEvent) => e.preventDefault();
let unsaved = 0;

/**
 * Changes go one after another, and closing the tab would lose those still waiting. Counted
 * for the whole app, since the row or the page they came from may be gone by then.
 */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  if (unsaved++ === 0) window.addEventListener("beforeunload", warn);
  try {
    return await work();
  } finally {
    if (--unsaved === 0) window.removeEventListener("beforeunload", warn);
  }
}

/**
 * Runs server actions in a transition. While one runs, `optimistic` (called first) shows its
 * expected result; on failure that goes away by itself and `error` explains why.
 */
export function useSave() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(timer);
  }, [error]);

  function save(action: () => Promise<ActionResult>, optimistic?: () => void) {
    setError(null);
    startTransition(async () => {
      optimistic?.();
      const result = await guarded(action).catch(() => null);
      if (!result?.ok) setError(MESSAGES[result?.error ?? "network"]);
    });
  }

  return { save, pending, error };
}

export function ErrorToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit max-w-[90vw] rounded-md bg-ink px-4 py-3 text-sm font-medium text-paper shadow-lg sm:bottom-6"
    >
      {message}
    </p>
  );
}
