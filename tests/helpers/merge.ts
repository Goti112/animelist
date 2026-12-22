import type { Db } from "@/db/client";
import { mergeImportedEntries, type MergeItem } from "@/server/import/merge";

/** Merges one entry and says what became of it. */
export async function mergeOne(
  db: Db,
  userId: string,
  anime: MergeItem["anime"],
  entry: MergeItem["entry"],
) {
  const counts = await mergeImportedEntries(db, userId, [{ anime, entry }]);
  return (["added", "updated", "unchanged"] as const).find((outcome) => counts[outcome] === 1);
}
