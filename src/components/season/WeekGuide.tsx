"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Cover } from "@/components/anime/Cover";
import { groupByDay } from "@/lib/week";

export interface GuideShow {
  anilistId: number;
  title: string;
  coverUrl: string | null;
  /** ISO date and time. */
  airsAt: string;
  episode: number | null;
  mine: boolean;
}

const subscribe = () => () => {};
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The week's episodes by day, in the reader's own time zone once the page is running. */
export function WeekGuide({ shows, now }: { shows: GuideShow[]; now: string }) {
  const zone = useSyncExternalStore(subscribe, localZone, () => "UTC");
  const [onlyMine, setOnlyMine] = useState(false);
  const hasMine = shows.some((show) => show.mine);
  const days = groupByDay(
    onlyMine ? shows.filter((show) => show.mine) : shows,
    new Date(now),
    zone,
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-muted">
        <p>Times in {zone.replaceAll("_", " ")}.</p>
        {hasMine && (
          <label className="flex cursor-pointer items-center gap-2 text-ink">
            <input
              type="checkbox"
              ref={(box) => {
                // Ticked before the scripts loaded, it would have no effect.
                if (box) box.checked = onlyMine;
              }}
              checked={onlyMine}
              onChange={(e) => setOnlyMine(e.target.checked)}
              className="size-4 accent-(--ink)"
            />
            Only shows on my list
          </label>
        )}
      </div>
      <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {days.map((day, i) => (
          <section key={day.key} aria-label={day.label} className="min-w-0">
            <h2 className="border-b-2 border-ink pb-1 text-xl">
              <span className={i === 0 ? "bg-mark px-1.5 text-on-mark" : ""}>
                {i === 0 ? "Today" : day.label}
              </span>
            </h2>
            {day.items.length ? (
              <ul>
                {day.items.map(({ show, time, episode, aired }) => (
                  <li
                    key={show.anilistId}
                    className={`flex items-center gap-3 border-b py-2 ${show.mine ? "-mx-2 rounded bg-mark px-2 text-on-mark" : ""}`}
                  >
                    <time dateTime={show.airsAt} className="w-11 shrink-0 text-sm tabular-nums">
                      {time}
                    </time>
                    <Cover url={show.coverUrl} width={32} />
                    <div className="min-w-0">
                      <Link
                        href={`/anime/${show.anilistId}`}
                        className="line-clamp-2 text-[0.9375rem] leading-snug font-semibold hover:underline"
                      >
                        {show.title}
                      </Link>
                      {episode !== null && (
                        <span className="text-sm opacity-75">
                          Episode {episode}
                          {aired && " · Aired"}
                          {show.mine && <span className="sr-only">, on your list</span>}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-3 text-sm text-muted">Nothing on.</p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
