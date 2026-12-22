import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { anime, listEntries } from "@/db/schema";

const score = (x10: number | null) => (x10 === null ? null : x10 / 10);

/** The whole list with what the user entered, for them to keep or take elsewhere. */
export async function exportList(db: Db, userId: string) {
  const rows = await db
    .select({
      entry: listEntries,
      // Not its description, which is most of the row.
      anime: { titleRomaji: anime.titleRomaji, anilistId: anime.anilistId, malId: anime.malId },
    })
    .from(listEntries)
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(eq(listEntries.userId, userId))
    .orderBy(asc(anime.titleRomaji), asc(anime.id));
  return rows.map(({ entry, anime }) => ({
    title: anime.titleRomaji,
    anilistId: anime.anilistId,
    malId: anime.malId,
    status: entry.status,
    progress: entry.progress,
    score: score(entry.scoreX10),
    scores: {
      story: score(entry.storyX10),
      animation: score(entry.animationX10),
      music: score(entry.musicX10),
      characters: score(entry.charactersX10),
    },
    favorite: entry.favoritePosition,
    startedAt: entry.startedAt,
    finishedAt: entry.finishedAt,
  }));
}
