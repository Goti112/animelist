import { and, asc, count, eq, ilike, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { follows, profiles } from "@/db/schema";
import { getProfileByUsername } from "@/server/profiles/service";
import { withoutNulls } from "@/server/text";

const MIN_QUERY_LENGTH = 2;
const MAX_FOUND = 20;

/** False when there is nobody to follow: an unknown or private profile, or oneself. */
export async function follow(db: Db, followerId: string, username: string): Promise<boolean> {
  const profile = await getProfileByUsername(db, username);
  if (!profile?.isPublic || profile.userId === followerId) return false;
  await db
    .insert(follows)
    .values({ followerId, followeeId: profile.userId })
    .onConflictDoNothing();
  return true;
}

export async function unfollow(db: Db, followerId: string, username: string): Promise<void> {
  const profile = await getProfileByUsername(db, username);
  if (!profile) return;
  await db
    .delete(follows)
    .where(and(eq(follows.followerId, followerId), eq(follows.followeeId, profile.userId)));
}

/** For whoever goes private: the people already following would keep seeing their name. */
export async function removeFollower(db: Db, userId: string, username: string): Promise<void> {
  const profile = await getProfileByUsername(db, username);
  if (!profile) return;
  await db
    .delete(follows)
    .where(and(eq(follows.followerId, profile.userId), eq(follows.followeeId, userId)));
}

export async function isFollowing(db: Db, followerId: string, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: follows.followeeId })
    .from(follows)
    .where(and(eq(follows.followerId, followerId), eq(follows.followeeId, userId)));
  return rows.length > 0;
}

export async function getFollowCounts(
  db: Db,
  userId: string,
): Promise<{ followers: number; following: number }> {
  const [[followers], [following]] = await Promise.all([
    db.select({ n: count() }).from(follows).where(eq(follows.followeeId, userId)),
    db.select({ n: count() }).from(follows).where(eq(follows.followerId, userId)),
  ]);
  return { followers: followers.n, following: following.n };
}

export interface Person {
  username: string;
  isPublic: boolean;
}

export async function getFollowing(db: Db, userId: string): Promise<Person[]> {
  return db
    .select({ username: profiles.username, isPublic: profiles.isPublic })
    .from(follows)
    .innerJoin(profiles, eq(profiles.userId, follows.followeeId))
    .where(eq(follows.followerId, userId))
    .orderBy(asc(profiles.username));
}

export async function getFollowers(db: Db, userId: string): Promise<Person[]> {
  return db
    .select({ username: profiles.username, isPublic: profiles.isPublic })
    .from(follows)
    .innerJoin(profiles, eq(profiles.userId, follows.followerId))
    .where(eq(follows.followeeId, userId))
    .orderBy(asc(profiles.username));
}

/** Public profiles whose username contains `rawQuery`: exact match, then those starting so. */
export async function searchProfiles(db: Db, rawQuery: string): Promise<{ username: string }[]> {
  const query = withoutNulls(rawQuery).trim().toLowerCase();
  if (query.length < MIN_QUERY_LENGTH) return [];
  const escaped = query.replace(/[\\%_]/g, "\\$&");
  return db
    .select({ username: profiles.username })
    .from(profiles)
    .where(and(eq(profiles.isPublic, true), ilike(profiles.username, `%${escaped}%`)))
    .orderBy(
      sql`${profiles.username} <> ${query}`,
      sql`${profiles.username} NOT LIKE ${`${escaped}%`}`,
      asc(profiles.username),
    )
    .limit(MAX_FOUND);
}
