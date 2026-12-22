import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { anime, listEntries } from "@/db/schema";
import type { ImportedEntry } from "./normalize";

/** What an import calls a show of the catalog, and what it says about it. */
export interface MergeItem {
  anime: { id: number; episodes: number | null };
  entry: ImportedEntry;
}
export type MergeCounts = Record<"added" | "updated" | "unchanged", number>;

const MAX_PROGRESS = 100_000;

function rowOf(userId: string, { anime: show, entry }: MergeItem) {
  const episodes = show.episodes || null;
  const progress =
    entry.status === "completed" && episodes !== null
      ? episodes
      : Math.min(entry.progress, episodes ?? MAX_PROGRESS);
  // Reaching the last known episode completes the show.
  const status = episodes !== null && progress >= episodes ? "completed" : entry.status;

  // Of two dates that contradict each other, the finish says more.
  const { finishedAt, scoreX10 } = entry;
  const startedAt =
    entry.startedAt && finishedAt && entry.startedAt > finishedAt ? null : entry.startedAt;
  return { userId, animeId: show.id, status, progress, scoreX10, startedAt, finishedAt };
}

/**
 * Merges imported entries, each of a different show, into the user's list: whichever is
 * further along wins, and scores and dates only fill gaps. A single statement evaluated
 * against the locked rows, so a change the user makes at the same time is not lost, and one
 * trip to the database however many there are. One entry it rejects undoes them all.
 */
export async function mergeImportedEntries(
  db: Db,
  userId: string,
  items: MergeItem[],
): Promise<MergeCounts> {
  if (!items.length) return { added: 0, updated: 0, unchanged: 0 };
  const local = listEntries;
  const advances = sql`((excluded.status = 'completed' AND ${local.status} <> 'completed') OR excluded.progress > ${local.progress})`;
  const episodes = sql`(SELECT NULLIF(${anime.episodes}, 0) FROM ${anime} WHERE ${anime.id} = excluded.anime_id)`;
  const furthest = sql`GREATEST(excluded.progress, ${local.progress})`;
  const nextStatus = sql`CASE WHEN ${furthest} >= ${episodes} THEN 'completed' ELSE excluded.status END`;
  const mergedStatus = sql`CASE WHEN ${advances} THEN ${nextStatus} ELSE ${local.status} END`;
  // A date that would put the end before the start is left out.
  const fillsStart = sql`(${local.startedAt} IS NULL AND excluded.started_at <= COALESCE(${local.finishedAt}, 'infinity'::date))`;
  const fillsFinish = sql`(${local.finishedAt} IS NULL AND excluded.finished_at >= COALESCE(${local.startedAt}, '-infinity'::date))`;
  const fillsGap = sql`(
    (${local.scoreX10} IS NULL AND excluded.score_x10 IS NOT NULL)
    OR ${fillsStart}
    OR ${fillsFinish}
  )`;

  const rows = await db
    .insert(listEntries)
    .values(items.map((item) => rowOf(userId, item)))
    .onConflictDoUpdate({
      target: [listEntries.userId, listEntries.animeId],
      set: {
        progress: sql`CASE WHEN ${advances} THEN ${furthest} ELSE ${local.progress} END`,
        progressBeforeCompleted: sql`CASE WHEN NOT ${advances} THEN ${local.progressBeforeCompleted} END`,
        previousFinishedAt: sql`CASE WHEN NOT ${advances} THEN ${local.previousFinishedAt} END`,
        status: mergedStatus,
        // Imports are not news for the user's followers.
        statusChangedAt: sql`CASE WHEN ${mergedStatus} = ${local.status} THEN ${local.statusChangedAt} END`,
        scoreX10: sql`COALESCE(${local.scoreX10}, excluded.score_x10)`,
        startedAt: sql`CASE WHEN ${fillsStart} THEN excluded.started_at ELSE ${local.startedAt} END`,
        finishedAt: sql`CASE WHEN ${fillsFinish} THEN excluded.finished_at ELSE ${local.finishedAt} END`,
        // Not now(), when the batch began: the user may have changed the show since.
        updatedAt: sql`clock_timestamp()`,
      },
      setWhere: sql`${advances} OR ${fillsGap}`,
    })
    // xmax is 0 only on a row this statement inserted.
    .returning({ inserted: sql<boolean>`(xmax = 0)` });

  const added = rows.filter((row) => row.inserted).length;
  return { added, updated: rows.length - added, unchanged: items.length - rows.length };
}
