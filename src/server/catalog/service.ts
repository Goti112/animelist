import { and, asc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  type Anime,
  anime,
  animeGenres,
  animeStudios,
  genres,
  studios,
} from "@/db/schema";
import { type AniListClient, AniListUnavailableError } from "@/server/anilist/client";
import { type MappedAnime, mapMedia } from "@/server/anilist/map";
import { withoutNulls } from "@/server/text";

const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_QUERY_LENGTH = 2;
const MAX_LOCAL_HITS = 20;
const ENOUGH_LOCAL_HITS = 5;

export async function upsertAnime(db: Db, mapped: MappedAnime): Promise<Anime> {
  const values = { ...mapped.anime, syncedAt: new Date() };
  // Sorted so that concurrent upserts lock shared genre and studio rows in the same order.
  const genreNames = [...new Set(mapped.genres)].sort();
  const studioRows = [...new Map(mapped.studios.map((s) => [s.anilistId, s])).values()].sort(
    (a, b) => a.anilistId - b.anilistId,
  );

  return db.transaction(async (tx) => {
    if (values.malId != null) {
      // AniList can relink a MAL id to another show; the unique index allows only one holder.
      await tx
        .update(anime)
        .set({ malId: null })
        .where(and(eq(anime.malId, values.malId), ne(anime.anilistId, values.anilistId)));
    }
    const [row] = await tx
      .insert(anime)
      .values(values)
      .onConflictDoUpdate({ target: anime.anilistId, set: values })
      .returning();

    await tx.delete(animeGenres).where(eq(animeGenres.animeId, row.id));
    if (genreNames.length) {
      await tx
        .insert(genres)
        .values(genreNames.map((name) => ({ name })))
        .onConflictDoNothing();
      const stored = await tx
        .select({ id: genres.id })
        .from(genres)
        .where(inArray(genres.name, genreNames));
      await tx.insert(animeGenres).values(stored.map((g) => ({ animeId: row.id, genreId: g.id })));
    }

    await tx.delete(animeStudios).where(eq(animeStudios.animeId, row.id));
    if (studioRows.length) {
      const stored = await tx
        .insert(studios)
        .values(studioRows)
        .onConflictDoUpdate({ target: studios.anilistId, set: { name: sql`excluded.name` } })
        .returning({ id: studios.id });
      await tx
        .insert(animeStudios)
        .values(stored.map((s) => ({ animeId: row.id, studioId: s.id })));
    }
    return row;
  });
}

/** Runs an AniList call, resolving to null when AniList is unavailable. */
async function orNullIfUnavailable<T>(call: Promise<T>): Promise<T | null> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof AniListUnavailableError) return null;
    throw error;
  }
}

function needsRefresh(row: Anime): boolean {
  return row.status === "RELEASING" && Date.now() - row.syncedAt.getTime() > STALE_AFTER_MS;
}

export async function getAnime(
  db: Db,
  client: AniListClient,
  anilistId: number,
): Promise<Anime | null> {
  const [local] = await db.select().from(anime).where(eq(anime.anilistId, anilistId));
  if (local && !needsRefresh(local)) return local;

  const media = await orNullIfUnavailable(client.getMedia(anilistId));
  return media ? upsertAnime(db, mapMedia(media)) : (local ?? null);
}

/** Falls back to the score for shows not synced since popularity is stored. */
export const bestKnownFirst = [
  sql`${anime.popularity} desc nulls last`,
  sql`${anime.averageScore} desc nulls last`,
  asc(anime.id),
];

function searchLocal(db: Db, query: string): Promise<Anime[]> {
  const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  return db
    .select()
    .from(anime)
    .where(
      and(
        eq(anime.isAdult, false),
        or(
          ilike(anime.titleRomaji, pattern),
          ilike(anime.titleEnglish, pattern),
          ilike(anime.titleNative, pattern),
        ),
      ),
    )
    .orderBy(
      sql`${query.toLowerCase()} in (lower(${anime.titleRomaji}), lower(coalesce(${anime.titleEnglish}, '')), lower(coalesce(${anime.titleNative}, ''))) desc`,
      ...bestKnownFirst,
    )
    .limit(MAX_LOCAL_HITS);
}

export async function searchCatalog(
  db: Db,
  client: AniListClient,
  rawQuery: string,
): Promise<Anime[]> {
  const query = withoutNulls(rawQuery).trim();
  if (query.length < MIN_QUERY_LENGTH) return [];

  const local = await searchLocal(db, query);
  if (local.length >= ENOUGH_LOCAL_HITS) return local;

  const remote = (await orNullIfUnavailable(client.search(query))) ?? [];
  // A Map keeps local hits first while taking the fresh row for shows found in both.
  const merged = new Map(local.map((row) => [row.anilistId, row]));
  for (const media of remote) {
    merged.set(media.id, await upsertAnime(db, mapMedia(media)));
  }
  return [...merged.values()];
}

export type AnimeWithGenresStudios = Anime & {
  genres: string[];
  studios: { anilistId: number; name: string }[];
};

export async function getAnimeWithGenresStudios(
  db: Db,
  animeId: number,
): Promise<AnimeWithGenresStudios | null> {
  const [row] = await db.select().from(anime).where(eq(anime.id, animeId));
  if (!row) return null;
  const [genreRows, studioRows] = await Promise.all([
    db
      .select({ name: genres.name })
      .from(animeGenres)
      .innerJoin(genres, eq(genres.id, animeGenres.genreId))
      .where(eq(animeGenres.animeId, animeId))
      .orderBy(asc(genres.name)),
    db
      .select({ anilistId: studios.anilistId, name: studios.name })
      .from(animeStudios)
      .innerJoin(studios, eq(studios.id, animeStudios.studioId))
      .where(eq(animeStudios.animeId, animeId))
      .orderBy(asc(studios.name)),
  ]);
  return { ...row, genres: genreRows.map((g) => g.name), studios: studioRows };
}
