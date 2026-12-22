import Link from "next/link";
import { ShowCard } from "@/components/anime/ShowCard";
import { AddToListButton, OnYourList } from "@/components/list/AddToListButton";
import { Empty } from "@/components/ui/Empty";
import { Pager } from "@/components/ui/Pager";
import { getDb } from "@/db/client";
import { formatLabel, seasonLabel } from "@/lib/season";
import { getUserId } from "@/server/auth/session";
import { getSeasonShows, type SeasonOfYear, shiftSeason } from "@/server/catalog/browse";
import { getEntriesFor } from "@/server/list/service";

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
  const db = getDb();
  const [result, userId] = await Promise.all([
    getSeasonShows(db, current, { page }),
    getUserId(),
  ]);
  if (!result.shows.length) {
    return <Empty title={`Nothing listed for ${seasonLabel(current.season, current.year)}`} />;
  }
  const entries = userId
    ? await getEntriesFor(db, userId, result.shows.map((show) => show.id))
    : new Map();
  return (
    <div>
      <ul className="show-grid">
        {result.shows.map((show) => (
          <li key={show.id}>
            <ShowCard show={show}>
              <span className="text-sm text-muted">
                {[formatLabel(show.format), show.episodes && `${show.episodes} ep`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {userId &&
                (entries.has(show.id) ? <OnYourList /> : <AddToListButton animeId={show.id} />)}
            </ShowCard>
          </li>
        ))}
      </ul>
      <Pager
        page={result.page}
        pageCount={result.pageCount}
        href={(n) => `${seasonHref(current)}?page=${n}`}
      />
    </div>
  );
}
