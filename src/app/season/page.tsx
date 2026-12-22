import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { displayTitle } from "@/components/anime/Cover";
import { SeasonGrid, SeasonSwitch } from "@/components/season/SeasonGrid";
import { WeekGuide } from "@/components/season/WeekGuide";
import { Empty } from "@/components/ui/Empty";
import { GridSkeleton, RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { seasonLabel } from "@/lib/season";
import { getUserId } from "@/server/auth/session";
import { getAiringThisWeek } from "@/server/catalog/browse";
import { currentSeason } from "@/server/catalog/season";
import { getEntriesFor } from "@/server/list/service";

export const metadata: Metadata = {
  title: "This season",
  description: "What airs each day this week, in your time zone, and every show of the season.",
};

async function Week() {
  await connection();
  const db = getDb();
  const now = new Date();
  const [shows, userId] = await Promise.all([getAiringThisWeek(db, now), getUserId()]);
  if (!shows.length) return <Empty title="No episodes scheduled this week" />;
  const entries = userId ? await getEntriesFor(db, userId, shows.map((show) => show.id)) : null;
  return (
    <WeekGuide
      now={now.toISOString()}
      shows={shows.map((show) => ({
        anilistId: show.anilistId,
        title: displayTitle(show),
        coverUrl: show.coverUrl,
        airsAt: show.nextAiringAt.toISOString(),
        episode: show.nextAiringEpisode,
        mine: ["watching", "planning"].includes(entries?.get(show.id)?.status ?? ""),
      }))}
    />
  );
}

async function Season() {
  await connection();
  const current = currentSeason(new Date());
  return (
    <section aria-label="This season" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">Everything in {seasonLabel(current.season, current.year)}</h2>
        <SeasonSwitch current={current} />
      </div>
      <SeasonGrid current={current} />
    </section>
  );
}

export default function SeasonPage() {
  return (
    <main className="page flex flex-col gap-14">
      <section aria-label="This week" className="flex flex-col gap-4">
        <h1 className="page-title">This week</h1>
        <Suspense
          fallback={
            // As tall as the guide, or nearly: the season below must not jump.
            <div className="min-h-dvh">
              <RowsSkeleton />
            </div>
          }
        >
          <Week />
        </Suspense>
      </section>
      <Suspense fallback={<GridSkeleton />}>
        <Season />
      </Suspense>
    </main>
  );
}
