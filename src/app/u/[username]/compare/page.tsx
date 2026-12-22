import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Cover, displayTitle } from "@/components/anime/Cover";
import { ShowCard } from "@/components/anime/ShowCard";
import { Empty } from "@/components/ui/Empty";
import { RowsSkeleton } from "@/components/ui/Skeletons";
import { getDb } from "@/db/client";
import { withNext } from "@/lib/next-path";
import { getUserId } from "@/server/auth/session";
import { formatScore } from "@/server/list/score";
import { getProfileByUserId } from "@/server/profiles/service";
import { type ComparedShow, compareWith } from "@/server/social/compare";

type Params = PageProps<"/u/[username]/compare">["params"];

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: `You and ${(await params).username.toLowerCase()}` };
}

function verdict(percent: number) {
  if (percent >= 85) return "You could share a couch for a whole season.";
  if (percent >= 65) return "You agree on most of what matters.";
  if (percent >= 45) return "Some hits in common, some arguments ahead.";
  return "You two will never pick a show together.";
}

function ScoreTable({ name, shows, them }: { name: string; shows: ComparedShow[]; them: string }) {
  return (
    <section aria-label={name} className="min-w-0">
      <h2 className="section-title">{name}</h2>
      <table className="mt-3 w-full">
        <thead className="text-left text-sm text-muted">
          <tr>
            <th className="py-1 font-normal">Show</th>
            <th className="w-14 py-1 text-right font-normal">You</th>
            <th className="w-24 max-w-24 truncate py-1 pl-2 text-right font-normal">{them}</th>
          </tr>
        </thead>
        <tbody className="divide-y border-y">
          {shows.map((show) => (
            <tr key={show.anilistId}>
              <td className="py-2">
                <Link
                  href={`/anime/${show.anilistId}`}
                  className="flex items-center gap-3 font-semibold hover:underline"
                >
                  <Cover url={show.coverUrl} width={36} />
                  <span className="line-clamp-2 leading-snug">{displayTitle(show)}</span>
                </Link>
              </td>
              <td className="py-2 text-right tabular-nums">{formatScore(show.mineX10)}</td>
              <td className="py-2 text-right tabular-nums">{formatScore(show.theirsX10)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

async function Compare({ params }: { params: Params }) {
  const [{ username }, viewerId] = await Promise.all([params, getUserId()]);
  const here = `/u/${encodeURIComponent(username)}/compare`;
  if (!viewerId) redirect(withNext("/sign-in", here));
  const db = getDb();
  if (!(await getProfileByUserId(db, viewerId))) redirect(withNext("/onboarding", here));
  const result = await compareWith(db, { username, viewerId });
  if (!result) notFound();
  if (result.kind !== "visible") {
    if (result.kind === "self") redirect(`/u/${result.username}`);
    return <Empty title="This profile is private">You can only compare public lists.</Empty>;
  }

  const { percent, scored, shared } = result;
  return (
    <div className="flex flex-col gap-12">
      <header>
        <h1 className="page-title">
          You and{" "}
          <Link href={`/u/${result.username}`} className="hover:underline">
            {result.username}
          </Link>
        </h1>
        {percent === null ? (
          <p className="mt-4 max-w-prose text-muted">
            It takes 5 shows you have both scored to compare tastes, and you have {scored}. Rate more
            of what you have seen.
          </p>
        ) : (
          <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-2">
            <p className="text-8xl leading-[0.85] font-extrabold tabular-nums [font-stretch:70%]">
              {percent}%
            </p>
            <div>
              <p className="text-lg font-semibold">{verdict(percent)}</p>
              <p className="text-muted">
                From {scored} shows you both scored, of {shared} you have both seen.
              </p>
            </div>
          </div>
        )}
      </header>

      {result.recommendations.length > 0 && (
        <section aria-label="Recommendations">
          <h2 className="section-title">{result.username} loved these. You haven&apos;t seen them.</h2>
          <ul className="show-grid mt-4">
            {result.recommendations.map((show) => (
              <li key={show.anilistId}>
                <ShowCard show={show}>
                  <span className="text-sm text-muted">Rated {formatScore(show.theirsX10)}</span>
                </ShowCard>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(result.lovedByBoth.length > 0 || result.differences.length > 0) && (
        <div className="grid gap-10 md:grid-cols-2">
          {result.lovedByBoth.length > 0 && (
            <ScoreTable name="You both love" shows={result.lovedByBoth} them={result.username} />
          )}
          {result.differences.length > 0 && (
            <ScoreTable name="You disagree on" shows={result.differences} them={result.username} />
          )}
        </div>
      )}
    </div>
  );
}

export default function ComparePage({ params }: PageProps<"/u/[username]/compare">) {
  return (
    <main className="page">
      <Suspense fallback={<RowsSkeleton />}>
        <Compare params={params} />
      </Suspense>
    </main>
  );
}
