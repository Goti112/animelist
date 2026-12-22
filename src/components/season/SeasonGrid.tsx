import Link from "next/link";
import { ShowGrid } from "@/components/anime/ShowGrid";
import { Empty } from "@/components/ui/Empty";
import { Pager } from "@/components/ui/Pager";
import { getDb } from "@/db/client";
import { seasonLabel } from "@/lib/season";
import { getSeasonShows, type SeasonOfYear, shiftSeason } from "@/server/catalog/browse";

export const seasonHref = ({ season, year }: SeasonOfYear) =>
  `/season/${year}/${season.toLowerCase()}`;

export function SeasonSwitch({ current }: { current: SeasonOfYear }) {
  const previous = shiftSeason(current, -1);
  const next = shiftSeason(current, 1);
  return (
    <nav aria-label="Seasons" className="flex flex-wrap gap-2">
      <Link href={seasonHref(previous)} className="btn btn-sm">
        ← {seasonLabel(previous.season, previous.year)}
      </Link>
      <Link href={seasonHref(next)} className="btn btn-sm">
        {seasonLabel(next.season, next.year)} →
      </Link>
    </nav>
  );
}

export async function SeasonGrid({ current, page = 1 }: { current: SeasonOfYear; page?: number }) {
  const result = await getSeasonShows(getDb(), current, { page });
  if (!result.shows.length) {
    return <Empty title={`Nothing listed for ${seasonLabel(current.season, current.year)}`} />;
  }
  return (
    <div>
      <ShowGrid shows={result.shows} detail="episodes" />
      <Pager
        page={result.page}
        pageCount={result.pageCount}
        href={(n) => `${seasonHref(current)}?page=${n}`}
      />
    </div>
  );
}
