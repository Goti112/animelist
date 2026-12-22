import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { ShowCard } from "@/components/anime/ShowCard";
import { Bars, Columns, Figure, watchingTime } from "@/components/profile/Stats";
import { Empty } from "@/components/ui/Empty";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { parseYear } from "@/lib/year";
import { getUserId } from "@/server/auth/session";
import { formatScore } from "@/server/list/score";
import { getProfileByUsername } from "@/server/profiles/service";
import { getYearPage } from "@/server/profiles/year";

type Props = PageProps<"/u/[username]/year/[year]">;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const number = new Intl.NumberFormat("en");

const findProfile = cache((username: string) => getProfileByUsername(getDb(), username));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { username, year } = await params;
  const profile = await findProfile(username);
  if (!profile || !parseYear(year)) return {};
  if (!profile.isPublic) return { title: profile.username, robots: { index: false } };
  return {
    title: `${profile.username}'s ${year} in anime`,
    description: `What ${profile.username} finished in ${year}, and what they rated highest.`,
  };
}

async function Year({ params }: Pick<Props, "params">) {
  await connection();
  const [{ username, year: text }, viewerId] = await Promise.all([params, getUserId()]);
  const year = parseYear(text);
  if (!year) notFound();
  const page = await getYearPage(getDb(), { username, viewerId, year });
  if (!page) notFound();
  const profile = `/u/${page.username}`;
  if (page.kind === "private") {
    return (
      <div className="flex flex-col gap-8">
        <h1 className="page-title break-all">@{page.username}</h1>
        <Empty title="This profile is private">
          <p>Only {page.username} can see their list.</p>
        </Empty>
      </div>
    );
  }

  const most = Math.max(...page.months);
  const busiest = page.months.filter((count) => count === most).length === 1 && page.months.indexOf(most);
  const [first, second] = page.genres;
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-4">
        <h1 className="page-title break-words">
          <Link href={profile} className="hover:underline">
            @{page.username}
          </Link>
          &apos;s <span className="bg-mark px-2 text-on-mark">{year}</span>
        </h1>
        {page.years.some((one) => one !== year) && (
          <nav aria-label="Years" className="flex flex-wrap gap-1">
            {page.years.map((one) => (
              <Link
                key={one}
                href={`${profile}/year/${one}`}
                aria-current={one === year ? "page" : undefined}
                className="tab"
              >
                {one}
              </Link>
            ))}
          </nav>
        )}
        {page.isOwner && (
          <p className="max-w-prose text-sm text-muted">
            {page.isPublic ? "Anyone with the link can see this page." : "Only you can see this page."}
            {page.isPublic &&
              page.hasAdult &&
              " Visitors never see the adult shows on your list, and their numbers leave them out."}
          </p>
        )}
      </header>

      {page.finished === 0 ? (
        <Empty title={`Nothing finished in ${year}`}>
          <p>
            {page.isOwner
              ? "A show counts in the year of its finish date, which you can set on its page."
              : "Shows count in the year they were finished."}
          </p>
        </Empty>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Figure value={number.format(page.finished)} label="Shows finished" />
            <Figure value={number.format(page.episodes)} label="Episodes in them" />
            <Figure value={watchingTime(page.minutes)} label="Watching time" />
            <Figure value={formatScore(page.averageX10)} label="Average score" />
          </dl>
          {page.best.length > 0 && (
            <section aria-label="Best of the year" className="flex flex-col gap-4">
              <h2 className="section-title">Best of the year</h2>
              <ol className="show-grid">
                {page.best.map((show) => (
                  <li key={show.animeId}>
                    <ShowCard show={show}>
                      <span className="text-sm text-muted">Rated {formatScore(show.scoreX10)}</span>
                    </ShowCard>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
            <section aria-label="Month by month" className="flex flex-col gap-3">
              <h2 className="text-xl">{busiest === false ? "Month by month" : `Busiest in ${MONTHS[busiest]}`}</h2>
              <Columns
                title="Shows finished each month"
                items={page.months.map((count, i) => ({
                  label: MONTHS[i][0],
                  tip: `${count} in ${MONTHS[i]}`,
                  count,
                }))}
              />
            </section>
            {page.genres.length > 0 && (
              <section aria-label="Genres" className="flex flex-col gap-3">
                <h2 className="text-xl">{first.count === second?.count ? "Genres" : `Mostly ${first.name}`}</h2>
                <Bars items={page.genres} />
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function YearPage({ params }: Props) {
  return (
    <main className="page">
      <Suspense fallback={<RowsSkeleton />}>
        <Year params={params} />
      </Suspense>
    </main>
  );
}
