import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { anime, follows, listEntries, type ListStatus, profiles } from "@/db/schema";

const PAGE_SIZE = 30;
const MAX_INT = 2_147_483_647;
/** The end of the year 9999: later ones are written in a way Postgres does not read. */
const MAX_TIME = 253_402_300_799_999;

export interface FeedItem {
  id: number;
  username: string;
  status: ListStatus;
  scoreX10: number | null;
  at: Date;
  anime: {
    anilistId: number;
    titleRomaji: string;
    titleEnglish: string | null;
    coverUrl: string | null;
  };
}

/** `<milliseconds>_<entry id>` of the last item shown; undefined when it is anything else. */
function parseCursor(cursor: string | undefined): { at: Date; id: number } | undefined {
  const match = /^(\d{1,16})_(\d{1,10})$/.exec(cursor ?? "");
  if (!match) return undefined;
  const [time, id] = [Number(match[1]), Number(match[2])];
  return time <= MAX_TIME && id <= MAX_INT ? { at: new Date(time), id } : undefined;
}

/**
 * The latest status change of each show on the lists `userId` follows, newest first. `next`
 * is the `before` of the following page. Imports, adult shows and private lists stay out.
 */
export async function getFeed(
  db: Db,
  userId: string,
  { before }: { before?: string } = {},
): Promise<{ items: FeedItem[]; next: string | null }> {
  const cursor = parseCursor(before);
  const rows = await db
    .select({
      id: listEntries.id,
      username: profiles.username,
      status: listEntries.status,
      scoreX10: listEntries.scoreX10,
      at: listEntries.statusChangedAt,
      anime: {
        anilistId: anime.anilistId,
        titleRomaji: anime.titleRomaji,
        titleEnglish: anime.titleEnglish,
        coverUrl: anime.coverUrl,
      },
    })
    .from(follows)
    .innerJoin(profiles, eq(profiles.userId, follows.followeeId))
    .innerJoin(listEntries, eq(listEntries.userId, follows.followeeId))
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(
      and(
        eq(follows.followerId, userId),
        eq(profiles.isPublic, true),
        eq(anime.isAdult, false),
        isNotNull(listEntries.statusChangedAt),
        cursor &&
          sql`(${listEntries.statusChangedAt}, ${listEntries.id}) < (${cursor.at.toISOString()}::timestamptz, ${cursor.id}::int)`,
      ),
    )
    .orderBy(desc(listEntries.statusChangedAt), desc(listEntries.id))
    .limit(PAGE_SIZE + 1);

  const items = rows.slice(0, PAGE_SIZE).map((row) => ({ ...row, at: row.at! }));
  const last = items.at(-1);
  const hasMore = rows.length > PAGE_SIZE;
  return { items, next: hasMore && last ? `${last.at.getTime()}_${last.id}` : null };
}
