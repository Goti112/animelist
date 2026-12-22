import Link from "next/link";
import { Cover, displayTitle } from "@/components/anime/Cover";
import type { ListStatus } from "@/db/schema";
import { timeAgo } from "@/lib/dates";
import { formatScore } from "@/server/list/score";
import type { FeedItem } from "@/server/social/feed";

const VERBS: Record<ListStatus, string> = {
  watching: "is watching",
  completed: "finished",
  planning: "plans to watch",
  paused: "put on hold",
  dropped: "dropped",
};

export function FeedItems({ items, now }: { items: FeedItem[]; now: Date }) {
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-4 py-3">
          <Cover url={item.anime.coverUrl} width={44} />
          <div className="min-w-0">
            <p className="leading-snug wrap-anywhere">
              <Link href={`/u/${item.username}`} className="font-semibold hover:underline">
                {item.username}
              </Link>{" "}
              {VERBS[item.status]}{" "}
              <Link href={`/anime/${item.anime.anilistId}`} className="font-semibold hover:underline">
                {displayTitle(item.anime)}
              </Link>
            </p>
            <p className="text-sm text-muted">
              <time dateTime={item.at.toISOString()}>{timeAgo(item.at, now)}</time>
              {item.scoreX10 !== null && ` · Rated ${formatScore(item.scoreX10)}`}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
