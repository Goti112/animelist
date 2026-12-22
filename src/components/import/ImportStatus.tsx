"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ImportErrorCode, ImportJob, SkippedEntry } from "@/server/import/jobs";
import { SOURCE_LABELS } from "@/lib/import";

const POLL_MS = 2_000;

const STOPPED = "The import stopped unexpectedly. You can run it again.";
const ERRORS: Record<ImportErrorCode, string> = {
  user_not_found: "We couldn't find that user. Check the name, and that the list is public.",
  list_private:
    "That list is private. On MyAnimeList you can export it and upload the file instead.",
  source_unavailable: "The service didn't answer. Try again in a few minutes.",
  source_rejected:
    "Importing by username isn't working right now. You can export your list there and upload the file instead.",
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
    <section aria-label="Latest import" className="rounded-lg border bg-surface p-5">
      <div role="status" className="flex flex-col gap-3">
        {active ? (
          <>
            <p className="font-semibold">
              Importing from {SOURCE_LABELS[job.source]}…{" "}
              <span className="font-normal tabular-nums text-muted">
                {job.total === null
                  ? job.processed > 0
                    ? `${job.processed} so far`
                    : "Reading your list"
                  : `${job.processed} / ${job.total}`}
              </span>
            </p>
            <div aria-hidden className="h-2.5 overflow-hidden rounded-xs bg-line">
              <div
                className="h-full origin-left bg-mark transition-transform duration-500 motion-reduce:transition-none"
                style={{ transform: `scaleX(${job.total ? job.processed / job.total : 0.03})` }}
              />
            </div>
            <p className="text-sm text-muted">
              You can leave this page. It goes on without you.
            </p>
          </>
        ) : job.status === "error" ? (
          <>
            <p className="font-semibold">{ERRORS[job.errorCode ?? "unexpected"]}</p>
            {job.added + job.updated > 0 && (
              <p className="text-sm text-muted">
                Before it stopped: {job.added} added, {job.updated} updated. They are on your list.
              </p>
            )}
          </>
        ) : (
          <>
            <p className="font-semibold">
              {job.processed === 0
                ? "That list has no anime in it."
                : `${job.added} added · ${job.updated} updated · ${job.unchanged} unchanged · ${job.skipped.length} skipped`}
            </p>
            {job.added + job.updated > 0 && (
              <Link href="/list?status=completed" className="btn btn-primary btn-sm w-fit">
                See your list
              </Link>
            )}
          </>
        )}
      </div>
      {!active && job.skipped.length > 0 && (
        <details className="mt-3">
          <summary className="w-fit">Show skipped</summary>
          <ul className="mt-2 divide-y text-sm">
            {job.skipped.map((entry, i) => (
              <li key={i} className="flex justify-between gap-4 py-1">
                <span className="min-w-0 truncate">{entry.title}</span>
                <span className="shrink-0 text-muted">{REASONS[entry.reason]}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
