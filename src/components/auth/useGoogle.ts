"use client";

import { useState, useSyncExternalStore } from "react";
import { usePending } from "@/components/ui/usePending";
import { authProblem, googleProblem } from "@/lib/auth-problem";

type Answer = { error: { status: number; code?: string } | null };
const subscribe = () => () => {};

/** Going to Google: whether it is on its way, and what went wrong there or before leaving. */
export function useGoogle() {
  const returned = useSyncExternalStore(
    subscribe,
    () => googleProblem(window.location.search),
    () => null,
  );
  const [leaving, setLeaving] = usePending();
  /** Undefined until the first try from this page. */
  const [failed, setFailed] = useState<string | null>();

  async function go(leave: () => Promise<Answer>) {
    setLeaving(true);
    setFailed(null);
    const result = await leave().catch(() => null);
    // When all is well the page is already on its way to Google.
    if (result && !result.error) return;
    setFailed(authProblem(result?.error ?? null, {}, "Couldn't open Google. Please try again."));
    setLeaving(false);
  }

  return { go, leaving, problem: failed === undefined ? returned : failed };
}
