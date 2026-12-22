import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Cover, displayTitle } from "@/components/anime/Cover";
import { ShowCard } from "@/components/anime/ShowCard";
import { TryIt } from "@/components/home/TryIt";
import { EntryRow } from "@/components/list/EntryRow";
import { FeedItems } from "@/components/social/FeedItems";
import { Empty } from "@/components/ui/Empty";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { timeUntil } from "@/lib/dates";
import { seasonLabel } from "@/lib/season";
import { getUserId } from "@/server/auth/session";
import { getAiringThisWeek, getSeasonShows } from "@/server/catalog/browse";
import { currentSeason } from "@/server/catalog/season";
import { getEntriesFor, getListPage } from "@/server/list/service";
import { getProfileByUserId } from "@/server/profiles/service";
import { getFeed } from "@/server/social/feed";

const CONTINUE = 5;

async function Dashboard({ userId }: { userId: string }) {
  const db = getDb();
  if (!(await getProfileByUserId(db, userId))) redirect("/onboarding");
  const now = new Date();
  const [watching, airing, feed] = await Promise.all([
    getListPage(db, userId, { status: "watching" }),
    getAiringThisWeek(db, now),
    getFeed(db, userId),
  ]);
  // The places left go to what they plan to watch. In the same list, so that beginning one
  // moves its row instead of making it anew, which would lose what was still being saved.
  const planned =
    watching.entries.length < CONTINUE
      ? (await getListPage(db, userId, { status: "planning" })).entries
      : [];
  const shows = [...watching.entries, ...planned].slice(0, CONTINUE);
  const { counts } = watching;
  const entries = await getEntriesFor(db, userId, airing.map((show) => show.id));
  const upcoming = airing
    .filter((show) => entries.get(show.id)?.status === "watching")
    .slice(0, CONTINUE);

  return (
    <main className="page grid content-start gap-x-12 gap-y-12 md:grid-cols-[1fr_20rem]">
      <section aria-label="Keep watching" className="min-w-0">
        <h1 className="page-title">Keep watching</h1>
        {shows.length ? (
          <>
            {!counts.watching && (
              <p className="mt-2 text-muted">
                You aren&apos;t watching anything right now. Press +1 to begin one of your plans.
              </p>
            )}
            <ul className="mt-4 divide-y border-y">
              {shows.map((entry) => (
                <EntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              {counts.watching > 0 && (
                <Link href="/list?status=watching" className="btn btn-sm">
                  Everything you are watching ({counts.watching})
                </Link>
              )}
              {planned.length > 0 && (
                <Link href="/list?status=planning" className="btn btn-sm">
                  Everything you plan to watch ({counts.planning})
                </Link>
              )}
            </div>
          </>
        ) : (
          <div className="mt-6">
            <Empty title="You aren't watching anything">
              <p>Mark a first episode and it will wait for you here.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/season" className="btn btn-primary">
                  See this season
                </Link>
                <Link href="/import" className="btn">
                  Import your list
                </Link>
              </div>
            </Empty>
          </div>
        )}
      </section>
      <div className="flex min-w-0 flex-col gap-12">
        <section aria-label="Coming up">
          <h2 className="section-title">Coming up</h2>
          {upcoming.length ? (
            <ul className="mt-2 divide-y">
              {upcoming.map((show) => (
                <li key={show.id} className="flex items-center gap-3 py-2.5">
                  <Cover url={show.coverUrl} width={36} />
                  <div className="min-w-0">
                    <Link
                      href={`/anime/${show.anilistId}`}
                      className="line-clamp-2 leading-snug font-semibold hover:underline"
                    >
                      {displayTitle(show)}
                    </Link>
                    <p className="text-sm text-muted">
                      {show.nextAiringEpisode && `Episode ${show.nextAiringEpisode} `}
                      {timeUntil(show.nextAiringAt, now)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-muted">
              Nothing you are watching airs this week.{" "}
              <Link href="/season" className="text-link">
                See the whole week
              </Link>
            </p>
          )}
        </section>
        <section aria-label="Friends">
          <h2 className="section-title">From people you follow</h2>
          {feed.items.length ? (
            <>
              <FeedItems items={feed.items.slice(0, 5)} now={now} />
              <Link href="/feed" className="btn btn-sm mt-2">
                All activity
              </Link>
            </>
          ) : (
            <p className="mt-2 text-muted">
              Quiet for now.{" "}
              <Link href="/feed" className="text-link">
                Find people to follow
              </Link>
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

async function Landing() {
  const current = currentSeason(new Date());
  const { shows } = await getSeasonShows(getDb(), current, { pageSize: 12 });
  const example = shows[0];
  return (
    <main className="page flex flex-col gap-16">
      <section className="grid items-center gap-x-14 gap-y-10 md:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-6">
          <h1 className="text-5xl leading-[0.95] font-extrabold tracking-tight [font-stretch:72%] sm:text-7xl">
            Keep your place in every{" "}
            <span className="box-decoration-clone bg-mark px-2 text-on-mark">anime</span> you watch
          </h1>
          <p className="max-w-[46ch] text-lg">
            One press per episode, scores with half points, and a guide to what airs each day in
            your time zone. Your list from MyAnimeList or AniList comes with you.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/sign-up" className="btn btn-primary">
              Start your list
            </Link>
            <Link href="/search" className="btn">
              Search anime
            </Link>
          </div>
        </div>
        <TryIt
          title={example ? displayTitle(example) : "Your next favourite"}
          coverUrl={example?.coverUrl ?? null}
        />
      </section>
      {shows.length > 0 && (
        <section aria-label="This season" className="flex flex-col gap-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="section-title">
              Most popular in {seasonLabel(current.season, current.year)}
            </h2>
            <Link href="/season" className="text-link">
              What airs this week
            </Link>
          </div>
          <ul className="show-grid">
            {shows.map((show) => (
              <li key={show.id}>
                <ShowCard show={show} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="grid gap-8 border-t pt-10 sm:grid-cols-3">
        {[
          {
            title: "Bring the list you have",
            text: "Type your MyAnimeList or AniList username, or upload your export. Importing again never sets you back.",
          },
          {
            title: "See who you match with",
            text: "Follow friends, compare scores as a percentage, and get what they loved and you haven't seen.",
          },
          {
            title: "A profile worth sharing",
            text: "Ten favourites, your hours, how you score. Public or private, whichever you want.",
          },
        ].map(({ title, text }) => (
          <div key={title} className="flex flex-col gap-2">
            <h2 className="text-xl">{title}</h2>
            <p className="text-muted">{text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}

async function HomeContent() {
  await connection();
  const userId = await getUserId();
  return userId ? <Dashboard userId={userId} /> : <Landing />;
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <main className="page">
          <RowsSkeleton />
        </main>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
