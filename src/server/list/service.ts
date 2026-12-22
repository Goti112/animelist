import { and, asc, avg, count, desc, eq, ilike, inArray, or, type SQL, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { type Anime, anime, type ListEntry, listEntries, type ListStatus } from "@/db/schema";
import { LIST_STATUSES } from "@/lib/list-status";
import { withoutNulls } from "@/server/text";
import { parseScore } from "./score";

// Every mutation is scoped by (userId, animeId); none takes an entry id. Those that need an
// existing entry return null when the show is not on the user's list.

const MAX_PROGRESS = 100_000;

export class AnimeNotFoundError extends Error {
  override name = "AnimeNotFoundError";
}

export class InvalidProgressError extends Error {
  override name = "InvalidProgressError";
}

export class InvalidDateError extends Error {
  override name = "InvalidDateError";
}

export type ListEntryWithAnime = ListEntry & { anime: Anime };

/** Today in UTC, as stored in `date` columns. */
const today = () => new Date().toISOString().slice(0, 10);

const ownEntry = (userId: string, animeId: number) =>
  and(eq(listEntries.userId, userId), eq(listEntries.animeId, animeId));

/** The show's episode count, or null while unknown. */
async function getEpisodes(db: Db, animeId: number): Promise<number | null> {
  const [row] = await db
    .select({ episodes: anime.episodes })
    .from(anime)
    .where(eq(anime.id, animeId));
  if (!row) throw new AnimeNotFoundError(`No anime with id ${animeId}`);
  return row.episodes;
}

/** The entry's `statusChangedAt` once its status is `next`. */
const statusChange = (next: SQL) =>
  sql`CASE WHEN ${next} <> ${listEntries.status} THEN now() ELSE ${listEntries.statusChangedAt} END`;

type EntryChanges = PgUpdateSetSource<typeof listEntries>;

async function updateEntry(
  db: Db,
  userId: string,
  animeId: number,
  changes: EntryChanges,
): Promise<ListEntry | null> {
  const [row] = await db
    .update(listEntries)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(ownEntry(userId, animeId))
    .returning();
  return row ?? null;
}

/**
 * Column changes for moving an entry to `next` episodes: reaching the last one completes the
 * show and progress on a planned show starts it. Evaluated by Postgres against the locked row,
 * so concurrent updates can't lose a step.
 */
function progressChanges(next: SQL, episodes: number | null) {
  const { status, startedAt, finishedAt } = listEntries;
  const starts = sql`${status} = 'planning' AND ${next} > 0`;
  const started = sql`CASE WHEN ${starts} THEN COALESCE(${startedAt}, ${today()}::date) ELSE ${startedAt} END`;
  const watching = sql`CASE WHEN ${starts} THEN 'watching' ELSE ${status} END`;
  if (episodes === null) {
    return {
      progress: next,
      progressBeforeCompleted: null,
      previousFinishedAt: null,
      status: watching,
      statusChangedAt: statusChange(watching),
      startedAt: started,
    };
  }

  const capped = sql`LEAST(${next}, ${episodes}::int)`;
  const completes = sql`${next} >= ${episodes}::int`;
  const nextStatus = sql`CASE WHEN ${completes} THEN 'completed' WHEN ${starts} THEN 'watching' ELSE ${status} END`;
  return {
    progress: capped,
    progressBeforeCompleted: null,
    previousFinishedAt: null,
    status: nextStatus,
    statusChangedAt: statusChange(nextStatus),
    startedAt: started,
    finishedAt: sql`CASE WHEN ${completes} THEN COALESCE(${finishedAt}, ${today()}::date) ELSE ${finishedAt} END`,
  };
}

/** Idempotent: an existing entry is returned unchanged. */
export async function addToList(
  db: Db,
  userId: string,
  animeId: number,
  status: ListStatus = "planning",
): Promise<ListEntry> {
  const episodes = await getEpisodes(db, animeId);
  const [row] = await db
    .insert(listEntries)
    .values({
      userId,
      animeId,
      status,
      progress: status === "completed" ? (episodes ?? 0) : 0,
      statusChangedAt: sql`now()`,
      startedAt: status === "watching" ? today() : null,
      finishedAt: status === "completed" ? today() : null,
    })
    // A no-op update, because DO NOTHING would not return the existing row.
    .onConflictDoUpdate({ target: [listEntries.userId, listEntries.animeId], set: { userId } })
    .returning();
  return row;
}

export async function setStatus(
  db: Db,
  userId: string,
  animeId: number,
  status: ListStatus,
): Promise<ListEntry | null> {
  const changes: EntryChanges = {
    status,
    statusChangedAt: statusChange(sql`${status}::list_status`),
  };
  const { progress, progressBeforeCompleted: before } = listEntries;
  if (status === "completed") {
    const episodes = await getEpisodes(db, animeId);
    if (episodes !== null) {
      changes.progress = episodes;
      changes.progressBeforeCompleted = sql`CASE WHEN ${listEntries.status} = 'completed' THEN ${before} ELSE ${progress} END`;
    }
    const { finishedAt, previousFinishedAt: previous, startedAt } = listEntries;
    const restored = sql`CASE WHEN ${previous} >= COALESCE(${startedAt}, '-infinity'::date) THEN ${previous} END`;
    changes.finishedAt = sql`COALESCE(${finishedAt}, ${restored}, ${today()}::date)`;
    changes.previousFinishedAt = null;
  }
  // Finished on an earlier day, so leaving "completed" may be a slip.
  const leavesOldFinish = sql`(${listEntries.status} = 'completed' AND ${listEntries.finishedAt} < ${today()}::date)`;
  if (status !== "completed") {
    const undoes = sql`(${listEntries.status} = 'completed' AND ${before} IS NOT NULL)`;
    changes.progress = sql`CASE WHEN ${undoes} THEN ${before} ELSE ${progress} END`;
    changes.progressBeforeCompleted = null;
    changes.finishedAt = sql`CASE WHEN NOT ${undoes} THEN ${listEntries.finishedAt} END`;
    changes.previousFinishedAt = sql`CASE WHEN ${leavesOldFinish} THEN ${listEntries.finishedAt} ELSE ${listEntries.previousFinishedAt} END`;
  }
  if (status === "watching") {
    // A show finished long ago was not started today, even if nobody noted when.
    changes.startedAt = sql`CASE WHEN ${leavesOldFinish} OR ${listEntries.previousFinishedAt} IS NOT NULL THEN ${listEntries.startedAt} ELSE COALESCE(${listEntries.startedAt}, ${today()}::date) END`;
  }
  // Otherwise finishing it later would keep the old date.
  if (status === "watching" || status === "planning") changes.finishedAt = null;
  return updateEntry(db, userId, animeId, changes);
}

/** Adds one episode in a single atomic statement, creating the entry if there is none. */
export async function incrementProgress(
  db: Db,
  userId: string,
  animeId: number,
): Promise<ListEntry> {
  const episodes = await getEpisodes(db, animeId);
  const completes = episodes !== null && episodes <= 1;
  const [row] = await db
    .insert(listEntries)
    .values({
      userId,
      animeId,
      status: completes ? "completed" : "watching",
      progress: 1,
      statusChangedAt: sql`now()`,
      startedAt: today(),
      finishedAt: completes ? today() : null,
    })
    .onConflictDoUpdate({
      target: [listEntries.userId, listEntries.animeId],
      set: {
        ...progressChanges(sql`(${listEntries.progress} + 1)`, episodes),
        updatedAt: sql`now()`,
      },
    })
    .returning();
  return row;
}

export async function setProgress(
  db: Db,
  userId: string,
  animeId: number,
  n: number,
): Promise<ListEntry | null> {
  if (!Number.isInteger(n) || n < 0 || n > MAX_PROGRESS) {
    throw new InvalidProgressError("Progress must be a whole number of episodes");
  }
  const episodes = await getEpisodes(db, animeId);
  const changes = progressChanges(sql`${n}::int`, episodes);
  if (episodes === null || n >= episodes) return updateEntry(db, userId, animeId, changes);

  // Taking back the last episode reopens a completed show.
  const wasCompleted = sql`${listEntries.status} = 'completed'`;
  const status = sql`CASE WHEN ${wasCompleted} THEN 'watching' ELSE ${changes.status} END`;
  return updateEntry(db, userId, animeId, {
    ...changes,
    status,
    statusChangedAt: statusChange(status),
    finishedAt: sql`CASE WHEN ${wasCompleted} THEN NULL ELSE ${listEntries.finishedAt} END`,
  });
}

export async function setScore(
  db: Db,
  userId: string,
  animeId: number,
  input: unknown,
): Promise<ListEntry | null> {
  return updateEntry(db, userId, animeId, { scoreX10: parseScore(input) });
}

export interface CategoryScoresInput {
  story?: unknown;
  animation?: unknown;
  music?: unknown;
  characters?: unknown;
}

/** Categories left out (or undefined) keep their score; null clears it. */
export async function setCategoryScores(
  db: Db,
  userId: string,
  animeId: number,
  input: CategoryScoresInput,
): Promise<ListEntry | null> {
  const parse = (value: unknown) => (value === undefined ? undefined : parseScore(value));
  return updateEntry(db, userId, animeId, {
    storyX10: parse(input.story),
    animationX10: parse(input.animation),
    musicX10: parse(input.music),
    charactersX10: parse(input.characters),
  });
}

function parseDate(input: unknown): string | null {
  if (input === null) return null;
  const valid =
    typeof input === "string" &&
    /^(19|20|21)\d\d-\d\d-\d\d$/.test(input) &&
    // February 30th becomes a day in March.
    new Date(`${input}T00:00:00Z`).getTime() > -Infinity &&
    new Date(`${input}T00:00:00Z`).toISOString().startsWith(input);
  if (!valid) throw new InvalidDateError("Dates are written as YYYY-MM-DD");
  return input;
}

/** A date left out (or undefined) stays as it is; null clears it. */
export async function setDates(
  db: Db,
  userId: string,
  animeId: number,
  input: { startedAt?: unknown; finishedAt?: unknown },
): Promise<ListEntry | null> {
  const [entry] = await db.select().from(listEntries).where(ownEntry(userId, animeId));
  if (!entry) return null;
  const startedAt = input.startedAt === undefined ? entry.startedAt : parseDate(input.startedAt);
  const finishedAt =
    input.finishedAt === undefined ? entry.finishedAt : parseDate(input.finishedAt);
  if (startedAt && finishedAt && startedAt > finishedAt) {
    throw new InvalidDateError("A show cannot be finished before it is started");
  }
  return updateEntry(db, userId, animeId, {
    ...(input.startedAt !== undefined && { startedAt }),
    ...(input.finishedAt !== undefined && { finishedAt, previousFinishedAt: null }),
  });
}

/** Whether there was an entry to remove. */
export async function removeFromList(db: Db, userId: string, animeId: number): Promise<boolean> {
  const removed = await db
    .delete(listEntries)
    .where(ownEntry(userId, animeId))
    .returning({ id: listEntries.id });
  return removed.length > 0;
}

export async function getUserList(
  db: Db,
  userId: string,
  { status }: { status?: ListStatus } = {},
): Promise<ListEntryWithAnime[]> {
  const rows = await db
    .select({ entry: listEntries, anime })
    .from(listEntries)
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(and(eq(listEntries.userId, userId), status && eq(listEntries.status, status)))
    .orderBy(desc(listEntries.updatedAt), desc(listEntries.id));
  return rows.map((row) => ({ ...row.entry, anime: row.anime }));
}

export const LIST_SORTS = ["updated", "title", "score"] as const;
export type ListSort = (typeof LIST_SORTS)[number];

const LIST_PAGE_SIZE = 50;

const SORT_COLUMNS: Record<ListSort, SQL[]> = {
  updated: [],
  title: [sql`lower(coalesce(${anime.titleEnglish}, ${anime.titleRomaji}))`],
  score: [sql`${listEntries.scoreX10} desc nulls last`],
};

export interface ListPage {
  status: ListStatus;
  entries: ListEntryWithAnime[];
  /** How many entries match, on every page. */
  total: number;
  page: number;
  pageCount: number;
  /** Of the whole list, whatever the filters. */
  counts: Record<ListStatus, number>;
}

/** `page` counts from 1; anything out of range gives the closest one. */
export function clampPage(page: number, pageCount: number): number {
  return Number.isInteger(page) ? Math.min(Math.max(page, 1), pageCount) : 1;
}

/** Without a `status`, what they watch, else what they plan to, else whatever there is. */
export async function getListPage(
  db: Db,
  userId: string,
  {
    status: wanted,
    sort = "updated",
    query = "",
    page = 1,
  }: { status: ListStatus | null; sort?: ListSort; query?: string; page?: number },
): Promise<ListPage> {
  const countRows = await db
    .select({ status: listEntries.status, n: count() })
    .from(listEntries)
    .where(eq(listEntries.userId, userId))
    .groupBy(listEntries.status);
  const counts = Object.fromEntries(LIST_STATUSES.map((s) => [s, 0])) as Record<ListStatus, number>;
  for (const row of countRows) counts[row.status] = row.n;
  const usual: ListStatus[] = ["watching", "planning", ...LIST_STATUSES];
  const status = wanted ?? usual.find((s) => counts[s] > 0) ?? "watching";

  const filter = withoutNulls(query).trim();
  const pattern = `%${filter.replace(/[\\%_]/g, "\\$&")}%`;
  const matching = and(
    eq(listEntries.userId, userId),
    eq(listEntries.status, status),
    filter
      ? or(
          ilike(anime.titleRomaji, pattern),
          ilike(anime.titleEnglish, pattern),
          ilike(anime.titleNative, pattern),
        )
      : undefined,
  );
  const [{ total }] = await db
    .select({ total: count() })
    .from(listEntries)
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(matching);

  const pageCount = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  const current = clampPage(page, pageCount);
  const rows = await db
    .select({ entry: listEntries, anime })
    .from(listEntries)
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(matching)
    .orderBy(...SORT_COLUMNS[sort], desc(listEntries.updatedAt), asc(listEntries.id))
    .limit(LIST_PAGE_SIZE)
    .offset((current - 1) * LIST_PAGE_SIZE);

  return {
    status,
    entries: rows.map((row) => ({ ...row.entry, anime: row.anime })),
    total,
    page: current,
    pageCount,
    counts,
  };
}

/** The user's entries among `animeIds`, keyed by anime id. */
export async function getEntriesFor(
  db: Db,
  userId: string,
  animeIds: number[],
): Promise<Map<number, ListEntry>> {
  if (!animeIds.length) return new Map();
  const rows = await db
    .select()
    .from(listEntries)
    .where(and(eq(listEntries.userId, userId), inArray(listEntries.animeId, animeIds)));
  return new Map(rows.map((row) => [row.animeId, row]));
}

export async function getAnimeUserStats(
  db: Db,
  animeId: number,
): Promise<{ members: number; averageX10: number | null }> {
  const [row] = await db
    .select({ members: count(), average: avg(listEntries.scoreX10) })
    .from(listEntries)
    .where(eq(listEntries.animeId, animeId));
  return {
    members: row.members,
    averageX10: row.average === null ? null : Math.round(Number(row.average)),
  };
}

/** The AniList id of a planned show at random, those already out first; null without any. */
export async function pickPlanned(db: Db, userId: string): Promise<number | null> {
  const [show] = await db
    .select({ anilistId: anime.anilistId })
    .from(listEntries)
    .innerJoin(anime, eq(anime.id, listEntries.animeId))
    .where(and(eq(listEntries.userId, userId), eq(listEntries.status, "planning")))
    .orderBy(sql`${anime.status} is not distinct from 'NOT_YET_RELEASED'`, sql`random()`)
    .limit(1);
  return show?.anilistId ?? null;
}
