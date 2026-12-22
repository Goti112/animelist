import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { anime, follows, listEntries, type ListStatus, profiles } from "@/db/schema";

const MAX_SHOWN = 12;

export interface FollowedEntry {
  username: string;
  status: ListStatus;
  progress: number;
  scoreX10: number | null;
}

/** A show on the lists `userId` follows, best scores first. Private lists and adult shows stay out. */
export async function getFollowedEntries(
  db: Db,
  userId: string,
  animeId: number,
): Promise<FollowedEntry[]> {
  return db
    .select({
      username: profiles.username,
      status: listEntries.status,
      progress: listEntries.progress,
      scoreX10: listEntries.scoreX10,
    })
    .from(follows)
    .innerJoin(profiles, eq(profiles.userId, follows.followeeId))
    .innerJoin(listEntries, eq(listEntries.userId, follows.followeeId))
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(
      and(
        eq(follows.followerId, userId),
        eq(listEntries.animeId, animeId),
        eq(profiles.isPublic, true),
        eq(anime.isAdult, false),
      ),
    )
    .orderBy(sql`${listEntries.scoreX10} desc nulls last`, asc(profiles.username))
    .limit(MAX_SHOWN);
}
