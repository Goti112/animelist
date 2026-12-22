import { AddToListButton, OnYourList } from "@/components/list/AddToListButton";
import { getDb } from "@/db/client";
import type { Anime } from "@/db/schema";
import { formatLabel } from "@/lib/season";
import { getUserId } from "@/server/auth/session";
import { getEntriesFor } from "@/server/list/service";
import { displayTitle } from "./Cover";
import { ShowCard } from "./ShowCard";

/** Shows with their year, and for someone signed in a button to add each. */
export async function ShowGrid({
  shows,
  detail = "year",
}: {
  shows: Anime[];
  detail?: "year" | "episodes";
}) {
  const userId = await getUserId();
  const entries = userId
    ? await getEntriesFor(getDb(), userId, shows.map((show) => show.id))
    : new Map();
  return (
    <ul className="show-grid">
      {shows.map((show) => (
        <li key={show.id}>
          <ShowCard show={show}>
            <span className="text-sm text-muted">
              {[
                formatLabel(show.format),
                detail === "year" ? show.seasonYear : show.episodes && `${show.episodes} ep`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {userId &&
              (entries.has(show.id) ? (
                <OnYourList />
              ) : (
                <AddToListButton animeId={show.id} title={displayTitle(show)} />
              ))}
          </ShowCard>
        </li>
      ))}
    </ul>
  );
}
