import Link from "next/link";
import { Cover, displayTitle } from "@/components/anime/Cover";
import type { ListEntryWithAnime } from "@/server/list/service";
import { EntryControls } from "./EntryControls";
import { toEntryState } from "./optimistic";

export function EntryRow({ entry }: { entry: ListEntryWithAnime }) {
  const { anime } = entry;
  return (
    <li className="flex gap-4 py-4">
      <Link href={`/anime/${anime.anilistId}`} tabIndex={-1} aria-hidden>
        <Cover url={anime.coverUrl} width={64} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Link
          href={`/anime/${anime.anilistId}`}
          className="line-clamp-2 text-[1.0625rem] leading-snug font-semibold hover:underline"
        >
          {displayTitle(anime)}
        </Link>
        <EntryControls animeId={anime.id} episodes={anime.episodes} entry={toEntryState(entry)} />
      </div>
    </li>
  );
}
