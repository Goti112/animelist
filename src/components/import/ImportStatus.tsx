"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ImportErrorCode, ImportJob, SkippedEntry } from "@/server/import/jobs";
import { SOURCE_LABELS } from "@/lib/import";

const POLL_MS = 2_000;

const STOPPED = "The import stopped unexpectedly. You can run it again.";
const ERRORS: Record<ImportErrorCode, string> = {
  user_not_found: "We couldn't find that user.",
  list_private:
    "That list is private. On MyAnimeList you can export it and upload the file instead.",
  source_unavailable: "The service didn't answer. Try again in a few minutes.",
  interrupted: STOPPED,
  unexpected: STOPPED,
};

const REASONS: Record<SkippedEntry["reason"], string> = {
  not_on_anilist: "Not on AniList",
  failed: "Couldn't import",
};

const isActive = (job: ImportJob) => job.status === "pending" || job.status === "running";

/** Null when the answer is no use; the next poll will try again. */
async function fetchLatest(): Promise<ImportJob | null> {
  try {
    const response = await fetch("/api/imports/latest", { cache: "no-store" });
    return response.ok ? ((await response.json()) as { job: ImportJob | null }).job : null;
  } catch {
    return null;
  }
}

export function ImportStatus({ initial }: { initial: ImportJob }) {
  const router = useRouter();
  const [job, setJob] = useState(initial);
  const active = isActive(job);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer = setTimeout(poll, POLL_MS);
    async function poll() {
      const latest = await fetchLatest();
      if (stopped) return;
      if (latest) setJob(latest);
      // Pages visited before now show the list without what was imported.
      if (latest && !isActive(latest)) router.refresh();
      else timer = setTimeout(poll, POLL_MS);
    }
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, router]);

  return (
    <section aria-label="Latest import" className="rounded-md border p-4 text-sm">
      <div role="status">
        {active ? (
          <p>
            Importing from {SOURCE_LABELS[job.source]}…{" "}
            <span className="tabular-nums">
              {job.total === null
                ? `${job.processed} so far`
                : `${job.processed} / ${job.total}`}
            </span>
          </p>
        ) : job.status === "error" ? (
          <p>{ERRORS[job.errorCode ?? "unexpected"]}</p>
        ) : (
          <p>
            {job.added} added · {job.updated} updated · {job.unchanged} unchanged ·{" "}
            {job.skipped.length} skipped
          </p>
        )}
      </div>
      {!active && job.skipped.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer">Show skipped</summary>
          <ul className="mt-2 divide-y">
            {job.skipped.map((entry) => (
              <li key={entry.ref} className="flex justify-between gap-4 py-1">
                <span className="min-w-0 truncate">{entry.title}</span>
                <span className="shrink-0 text-zinc-500">{REASONS[entry.reason]}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
