"use client";

import { useFormStatus } from "react-dom";

/** Waits for the answer: a second press would pick another show and open that one instead. */
export function PickButton() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="btn">
      Pick one for me
    </button>
  );
}
