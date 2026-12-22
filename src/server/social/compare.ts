import { and, asc, desc, eq, gte, isNull, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { anime, listEntries } from "@/db/schema";
import { getProfileByUsername } from "@/server/profiles/service";
import { compatibility } from "./compatibility";

const LOVED_X10 = 80;
const MAX_SHOWS = 5;
const MAX_RECOMMENDATIONS = 12;

export interface ComparedShow {
  anilistId: number;
  titleRomaji: string;
  titleEnglish: string | null;
  coverUrl: string | null;
  mineX10: number;
  theirsX10: number;
}

export type RecommendedShow = Omit<ComparedShow, "mineX10">;

export type Comparison =
  | { kind: "self" | "private"; username: string }
  | {
      kind: "visible";
      username: string;
      /** 0–100, or null with too few shows scored by both. */
      percent: number | null;
      /** Shows on both lists, planned ones aside. */
      shared: number;
      /** Those both have scored. */
      scored: number;
      lovedByBoth: ComparedShow[];
      differences: ComparedShow[];
      /** Loved by them, not seen by the viewer. */
      recommendations: RecommendedShow[];
    };

const showColumns = {
  anilistId: anime.anilistId,
  titleRomaji: anime.titleRomaji,
  titleEnglish: anime.titleEnglish,
  coverUrl: anime.coverUrl,
};

/** The viewer's list against that of `username`, adult shows aside; null if nobody has it. */
export async function compareWith(
  db: Db,
  { username, viewerId }: { username: string; viewerId: string },
): Promise<Comparison | null> {
  const profile = await getProfileByUsername(db, username);
  if (!profile) return null;
  if (profile.userId === viewerId) return { kind: "self", username: profile.username };
  if (!profile.isPublic) return { kind: "private", username: profile.username };

  const theirs = alias(listEntries, "theirs");
  const mine = alias(listEntries, "mine");
  const theirShows = and(eq(theirs.userId, profile.userId), eq(anime.isAdult, false));
  const myEntry = and(eq(mine.animeId, theirs.animeId), eq(mine.userId, viewerId));

  const [shared, recommendations] = await Promise.all([
    db
      .select({ ...showColumns, mineX10: mine.scoreX10, theirsX10: theirs.scoreX10 })
      .from(theirs)
      .innerJoin(anime, eq(anime.id, theirs.animeId))
      .innerJoin(mine, myEntry)
      .where(and(theirShows, ne(theirs.status, "planning"), ne(mine.status, "planning")))
      .orderBy(asc(anime.id)),
    db
      .select({ ...showColumns, theirsX10: theirs.scoreX10 })
      .from(theirs)
      .innerJoin(anime, eq(anime.id, theirs.animeId))
      .leftJoin(mine, myEntry)
      .where(
        and(
          theirShows,
          gte(theirs.scoreX10, LOVED_X10),
          or(isNull(mine.id), eq(mine.status, "planning")),
        ),
      )
      .orderBy(desc(theirs.scoreX10), desc(anime.averageScore), asc(anime.id))
      .limit(MAX_RECOMMENDATIONS),
  ]);

  const scored = shared.filter(
    (show): show is ComparedShow => show.mineX10 !== null && show.theirsX10 !== null,
  );
  const gap = (show: ComparedShow) => Math.abs(show.mineX10 - show.theirsX10);
  const sum = (show: ComparedShow) => show.mineX10 + show.theirsX10;

  return {
    kind: "visible",
    username: profile.username,
    percent: compatibility(scored.map((show) => [show.mineX10, show.theirsX10])),
    shared: shared.length,
    scored: scored.length,
    lovedByBoth: scored
      .filter((show) => show.mineX10 >= LOVED_X10 && show.theirsX10 >= LOVED_X10)
      .sort((a, b) => sum(b) - sum(a))
      .slice(0, MAX_SHOWS),
    differences: scored
      .filter((show) => gap(show) > 0)
      .sort((a, b) => gap(b) - gap(a))
      .slice(0, MAX_SHOWS),
    recommendations: recommendations as RecommendedShow[],
  };
}
