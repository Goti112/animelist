"use client";

import { useEffect, useState } from "react";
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
let last: Promise<unknown> = Promise.resolve();

/**
 * Does each piece of `work` once the one before has ended. Next also sends actions one by
 * one, but after moving to another page it no longer waits for the one on its way. Closing
 * the tab would lose those still waiting, so it asks first. For the whole app, since the row
 * or the page they came from may be gone by then.
 */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (unsaved++ === 0) window.addEventListener("beforeunload", warn);
  const mine = last.then(work);
  last = mine.catch(() => {});
  try {
    return await mine;
  } finally {
    if (--unsaved === 0) window.removeEventListener("beforeunload", warn);
  }
}

/**
 * Runs server actions, and explains in `error` why one failed. Not in a transition: React
 * would hold back any move to another page until the save ended.
 */
export function useSave() {
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 5000);
    return () => clearTimeout(timer);
  }, [error]);

  /** Never rejects; null when there was no answer. */
  async function save(action: () => Promise<ActionResult>): Promise<ActionResult | null> {
    setError(null);
    setWaiting((n) => n + 1);
    const result = await inTurn(action).catch(() => null);
    setWaiting((n) => n - 1);
    if (!result?.ok) setError(MESSAGES[result?.error ?? "network"]);
    return result;
  }

  return { save, pending: waiting > 0, error };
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
