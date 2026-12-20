import Link from "next/link";
import { Cover, displayTitle } from "@/components/anime/Cover";
import type { ListEntryWithAnime } from "@/server/list/service";
import { EntryControls } from "./EntryControls";

export function EntryRow({ entry }: { entry: ListEntryWithAnime }) {
  const { anime } = entry;
  return (
    <li className="flex gap-4 py-3">
      <Cover url={anime.coverUrl} width={56} />
      <div className="flex min-w-0 flex-col gap-2">
        <Link href={`/anime/${anime.anilistId}`} className="truncate font-medium hover:underline">
          {displayTitle(anime)}
        </Link>
        <EntryControls
          animeId={anime.id}
          episodes={anime.episodes}
          entry={{ status: entry.status, progress: entry.progress, scoreX10: entry.scoreX10 }}
        />
      </div>
    </li>
  );
}
