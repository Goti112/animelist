"use client";

import { useState } from "react";
import { Cover } from "@/components/anime/Cover";
import { EpisodeStrip } from "@/components/list/EpisodeStrip";

const EPISODES = 12;

/** The real thing to press: how an episode is marked, without an account. */
export function TryIt({ title, coverUrl }: { title: string; coverUrl: string | null }) {
  const [progress, setProgress] = useState(4);
  const done = progress === EPISODES;
  return (
    <div className="flex gap-4 rounded-lg border bg-surface p-4">
      <Cover url={coverUrl} width={92} />
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
        <p className="line-clamp-2 text-lg leading-snug font-semibold">{title}</p>
        <EpisodeStrip progress={progress} episodes={EPISODES} />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setProgress(done ? 0 : progress + 1)}
            className="btn btn-mark min-w-16"
          >
            {done ? "Again" : "+1"}
          </button>
          <span className="tabular-nums" aria-live="polite">
            {done ? "Finished" : `${progress} / ${EPISODES}`}
          </span>
        </div>
      </div>
    </div>
  );
}
