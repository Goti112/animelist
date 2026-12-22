"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import { pickPlannedAction } from "@/app/list/actions";

async function pick(): Promise<string | null> {
  try {
    await pickPlannedAction();
    return null;
  } catch (error) {
    // Opening the show arrives as an error too, which is Next's to handle.
    unstable_rethrow(error);
    return "Couldn't pick one. Check your connection and try again.";
  }
}

/** Opens a planned show at random. Waits for the answer: a second press would change the show. */
export function PickButton() {
  const [problem, action, pending] = useActionState(pick, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <button disabled={pending} className="btn">
        Pick one for me
      </button>
      {problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
    </form>
  );
}
