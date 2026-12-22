"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="page flex flex-col items-start justify-center gap-5">
      <h1 className="page-title">Something broke on our side</h1>
      <p className="max-w-prose text-muted">Your list is safe. Try again in a moment.</p>
      <button type="button" onClick={reset} className="btn btn-primary">
        Try again
      </button>
    </main>
  );
}
