import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { anime, listEntries, type ListStatus } from "@/db/schema";
import { clampPage } from "@/server/list/service";
import { getFollowCounts, isFollowing } from "@/server/social/follows";
import { getProfileByUsername } from "./service";
import { getProfileStats, type ProfileStats, visibleEntries } from "./stats";
import { getYears } from "./year";

const PAGE_SIZE = 50;

const entryColumns = {
  animeId: listEntries.animeId,
  anilistId: anime.anilistId,
  titleRomaji: anime.titleRomaji,
  titleEnglish: anime.titleEnglish,
  coverUrl: anime.coverUrl,
  episodes: anime.episodes,
  status: listEntries.status,
  progress: listEntries.progress,
  scoreX10: listEntries.scoreX10,
};

export interface ProfileEntry {
  animeId: number;
  anilistId: number;
  titleRomaji: string;
  titleEnglish: string | null;
  coverUrl: string | null;
  episodes: number | null;
  status: ListStatus;
  progress: number;
  scoreX10: number | null;
}

export type ProfilePage =
  | { kind: "private"; username: string }
  | {
      kind: "visible";
      username: string;
      isPublic: boolean;
      isOwner: boolean;
      /** Whether the list has adult shows, which only its owner may know. */
      hasAdult: boolean;
      followers: number;
      following: number;
      /** Whether the viewer follows this person. */
      isFollowed: boolean;
      favorites: ProfileEntry[];
      stats: ProfileStats;
      /** The last year with something finished, null if there is none. */
      latestYear: number | null;
      list: { entries: ProfileEntry[]; status: ListStatus | null; page: number; pageCount: number };
    };

export interface ProfileRequest {
  username: string;
  /** The signed-in user, or null. */
  viewerId: string | null;
  status?: ListStatus;
  /** From 1; anything out of range gives the closest page. */
  page?: number;
}

/**
 * A profile as `viewerId` may see it, or null if there is no such user. The only place that
 * decides what a visitor gets: read profiles through it.
 */
export async function getProfilePage(
  db: Db,
  { username, viewerId, status, page = 1 }: ProfileRequest,
): Promise<ProfilePage | null> {
  const profile = await getProfileByUsername(db, username);
  if (!profile) return null;
  const { userId, isPublic } = profile;
  const isOwner = viewerId === userId;
  if (!isPublic && !isOwner) return { kind: "private", username: profile.username };

  const visible = visibleEntries(userId, isOwner);
  const [stats, favorites, adult, followCounts, isFollowed, years] = await Promise.all([
    getProfileStats(db, userId, { includeAdult: isOwner }),
    db
      .select(entryColumns)
      .from(listEntries)
      .innerJoin(anime, eq(anime.id, listEntries.animeId))
      .where(and(visible, isNotNull(listEntries.favoritePosition)))
      .orderBy(asc(listEntries.favoritePosition)),
    isOwner
      ? db
          .select({ id: listEntries.id })
          .from(listEntries)
          .innerJoin(anime, eq(anime.id, listEntries.animeId))
          .where(and(visible, eq(anime.isAdult, true)))
          .limit(1)
      : [],
    getFollowCounts(db, userId),
    viewerId !== null && !isOwner && isFollowing(db, viewerId, userId),
    getYears(db, userId, { includeAdult: isOwner }),
  ]);

  const counts = stats.byStatus;
  const total = status ? counts[status] : Object.values(counts).reduce((sum, n) => sum + n, 0);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = clampPage(page, pageCount);
  const entries = await db
    .select(entryColumns)
    .from(listEntries)
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(and(visible, status && eq(listEntries.status, status)))
    .orderBy(desc(listEntries.updatedAt), desc(listEntries.id))
    .limit(PAGE_SIZE)
    .offset((current - 1) * PAGE_SIZE);

  return {
    kind: "visible",
    username: profile.username,
    isPublic,
    isOwner,
    hasAdult: adult.length > 0,
    ...followCounts,
    isFollowed,
    favorites,
    stats,
    latestYear: years[0] ?? null,
    list: { entries, status: status ?? null, page: current, pageCount },
  };
}
