import { and, eq, inArray, isNotNull, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listEntries, user } from "@/db/schema";
import { MAX_FAVORITES } from "@/lib/favorites";

export class InvalidFavoritesError extends Error {
  override name = "InvalidFavoritesError";
}

/** Replaces the user's favourites with `animeIds`, in that order; on error nothing changes. */
export async function setFavorites(db: Db, userId: string, animeIds: number[]): Promise<void> {
  if (animeIds.length > MAX_FAVORITES) throw new InvalidFavoritesError("Too many favourites");
  if (new Set(animeIds).size < animeIds.length) throw new InvalidFavoritesError("Repeated show");

  await db.transaction(async (tx) => {
    // One save at a time per user. This lock lets their list entries be inserted meanwhile.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("no key update");
    await tx
      .update(listEntries)
      .set({ favoritePosition: null })
      .where(and(eq(listEntries.userId, userId), isNotNull(listEntries.favoritePosition)));
    if (!animeIds.length) return;

    const cases: SQL[] = animeIds.map((id, i) => sql`WHEN ${id}::int THEN ${i + 1}::smallint`);
    const saved = await tx
      .update(listEntries)
      .set({ favoritePosition: sql`CASE ${listEntries.animeId} ${sql.join(cases, sql` `)} END` })
      .where(and(eq(listEntries.userId, userId), inArray(listEntries.animeId, animeIds)))
      .returning({ id: listEntries.id });
    if (saved.length < animeIds.length) throw new InvalidFavoritesError("Not on the list");
  });
}
