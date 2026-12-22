import { eq, inArray } from "drizzle-orm";
import { FatalError, getWorkflowMetadata } from "workflow";
import { getDb } from "@/db/client";
import { anime, user } from "@/db/schema";
import type { AniListMedia } from "@/server/anilist/client";
import { mapMedia } from "@/server/anilist/map";
import { upsertAnime } from "@/server/catalog/service";
import {
  failImport,
  finishImport,
  getImportInput,
  getImportPayload,
  type ImportErrorCode,
  type ImportInput,
  lockProgress,
  markRunning,
  recordProgress,
  setTotal,
  type SkippedEntry,
} from "@/server/import/jobs";
import { mergeImportedEntries, type MergeItem } from "@/server/import/merge";
import {
  dedupeEntries,
  fromAniList,
  fromMalApi,
  type ImportedEntry,
  type MalApiListItem,
} from "@/server/import/normalize";
import {
  getMalClient,
  MalListPrivateError,
  MalRejectedError,
  MalUserNotFoundError,
} from "@/server/mal/client";
import { waitForAniListSlot, withAniList } from "./anilist-budget";
import { OUTAGE_RETRIES, retryOutage } from "./retry";

type AnimeRef = { id: number; episodes: number | null };
/** A show to merge (null when AniList does not have it) or one already given up on. */
type ImportItem = { anime: AnimeRef | null; entry: ImportedEntry } | { skipped: SkippedEntry };
type StoredAnime = AnimeRef | "failed";

const MERGE_BATCH = 100;
const LOOKUP_BATCH = 500;
/** The most MAL ids AniList takes in one request. */
const ANILIST_BATCH = 50;
/** 500 entries each, far more than there are anime. */
const MAX_CHUNKS = 100;

export async function importWorkflow(jobId: string): Promise<void> {
  "use workflow";
  const job = await beginImport(jobId, getWorkflowMetadata().workflowRunId);
  if (!job) return;
  try {
    if (job.source === "anilist") await importFromAniList(jobId, job);
    else await importByMalIds(jobId, job);
    await endImport(jobId, null);
  } catch (error) {
    console.error(`Import ${jobId} failed`, error);
    await endImport(jobId, importErrorCode(error));
  }
}

async function importFromAniList(jobId: string, { userId, externalUsername }: ImportInput) {
  const merge = merger(jobId, userId);
  const seen = new Set<string>();
  for (let chunk = 1; chunk <= MAX_CHUNKS; chunk++) {
    await waitForAniListSlot();
    const { items, hasNextChunk } = await fetchAniListChunk(externalUsername ?? "", chunk);
    const fresh = items.filter((item) => {
      const ref = "skipped" in item ? item.skipped.ref : refOf(item.entry);
      return !seen.has(ref) && seen.add(ref);
    });
    // AniList does not say how long the list is until its last chunk.
    if (!hasNextChunk) await storeTotal(jobId, seen.size);
    await merge(fresh);
    if (!hasNextChunk) return;
  }
  throw new Error("The AniList list does not end");
}

async function importByMalIds(jobId: string, { source, userId, externalUsername }: ImportInput) {
  const { entries, skipped } =
    source === "mal" ? await fetchMalList(externalUsername ?? "") : await readPayload(jobId);
  await storeTotal(jobId, entries.length + skipped.length);
  const merge = merger(jobId, userId);
  await merge(skipped.map((s) => ({ skipped: s })));

  const missing: ImportedEntry[] = [];
  for (const slice of slices(entries, LOOKUP_BATCH)) {
    const known = await resolveMalIds(malIdsOf(slice));
    missing.push(...slice.filter((entry) => !known[entry.malId!]));
    await merge(withAnime(slice.filter((entry) => known[entry.malId!]), known));
  }
  for (const slice of slices(missing, ANILIST_BATCH)) {
    await waitForAniListSlot();
    const found = await fetchAndStoreByMalIds(malIdsOf(slice));
    await merge(withAnime(slice, found));
  }
}

/** Merges in batches, each told how many entries went before it. */
function merger(jobId: string, userId: string) {
  let done = 0;
  return async (items: ImportItem[]) => {
    for (const batch of slices(items, MERGE_BATCH)) {
      await mergeBatch(jobId, userId, batch, done);
      done += batch.length;
    }
  };
}

function slices<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

const malIdsOf = (entries: ImportedEntry[]) => entries.map((entry) => entry.malId!);

const withAnime = (entries: ImportedEntry[], byMalId: Record<number, StoredAnime>): ImportItem[] =>
  entries.map((entry) => {
    const anime = byMalId[entry.malId!] ?? null;
    return anime === "failed" ? { skipped: skip(entry, "failed") } : { anime, entry };
  });

const refOf = ({ anilistId, malId }: ImportedEntry) =>
  anilistId === null ? `mal:${malId}` : `anilist:${anilistId}`;

const skip = (entry: ImportedEntry, reason: SkippedEntry["reason"]): SkippedEntry => ({
  ref: refOf(entry),
  title: entry.title,
  reason,
});

/**
 * Whether an error is about the data itself, so that trying again is no use and only that
 * entry should be skipped: a malformed entry, or a value Postgres rejects (SQLSTATE classes
 * 22 and 23, and 21 for the same show twice in one batch). Anything else, such as a lost
 * connection, must fail the step to be retried.
 */
function isBadData(error: unknown): boolean {
  for (let e = error; e instanceof Error; e = e.cause) {
    if (e instanceof TypeError || /^2[123]/.test((e as { code?: string }).code ?? "")) return true;
  }
  return false;
}

const DEFINITIVE_CODES = ["user_not_found", "list_private", "source_rejected"] as const;
/** `RetryableError` is AniList's rate limit outlasting every retry. */
const OUTAGES = ["AniListUnavailableError", "MalUnavailableError", "RetryableError"];

/**
 * Why an import failed. Errors lose their class on the way from a step to the workflow, so
 * this goes by name and message, through any wrapping.
 */
export function importErrorCode(error: unknown): ImportErrorCode {
  for (let e = error; e instanceof Object; e = (e as Error).cause) {
    const { name, message } = e as Error;
    const definitive = DEFINITIVE_CODES.find((code) => code === message);
    if (definitive) return definitive;
    if (OUTAGES.includes(name)) return "source_unavailable";
  }
  return "unexpected";
}

/** Null when the job no longer exists: its user was deleted. */
async function beginImport(jobId: string, runId: string): Promise<ImportInput | null> {
  "use step";
  await markRunning(getDb(), jobId, runId);
  return getImportInput(getDb(), jobId);
}

async function endImport(jobId: string, error: ImportErrorCode | null) {
  "use step";
  if (error) await failImport(getDb(), jobId, error);
  else await finishImport(getDb(), jobId);
}

async function storeTotal(jobId: string, total: number) {
  "use step";
  await setTotal(getDb(), jobId, total);
}

type SourceList = { entries: ImportedEntry[]; skipped: SkippedEntry[] };

async function readPayload(jobId: string): Promise<SourceList> {
  "use step";
  return { entries: dedupeEntries(await getImportPayload(getDb(), jobId)), skipped: [] };
}

async function fetchMalList(username: string): Promise<SourceList> {
  "use step";
  const client = getMalClient();
  if (!client) throw new FatalError("MAL_CLIENT_ID is not configured");
  let items: MalApiListItem[];
  try {
    items = await client.getUserList(username);
  } catch (error) {
    if (error instanceof MalUserNotFoundError) throw new FatalError("user_not_found");
    if (error instanceof MalListPrivateError) throw new FatalError("list_private");
    if (error instanceof MalRejectedError) {
      console.error("Check MAL_CLIENT_ID", error);
      throw new FatalError("source_rejected");
    }
    throw retryOutage(error);
  }
  const entries: ImportedEntry[] = [];
  const skipped: SkippedEntry[] = [];
  for (const item of items) {
    try {
      entries.push(fromMalApi(item));
    } catch (error) {
      console.error("Could not read a MyAnimeList entry", error);
      skipped.push({ ref: "mal:unknown", title: "Unknown", reason: "failed" });
    }
  }
  return { entries: dedupeEntries(entries), skipped };
}
fetchMalList.maxRetries = OUTAGE_RETRIES;

async function store(media: AniListMedia): Promise<StoredAnime> {
  try {
    const { id, episodes } = await upsertAnime(getDb(), mapMedia(media));
    return { id, episodes };
  } catch (error) {
    if (!isBadData(error)) throw error;
    console.error(`Could not store AniList anime ${media.id}`, error);
    return "failed";
  }
}

async function fetchAniListChunk(
  username: string,
  chunk: number,
): Promise<{ items: ImportItem[]; hasNextChunk: boolean }> {
  "use step";
  const result = await withAniList((client) => client.getUserListChunk(username, chunk));
  if (!result) throw new FatalError("user_not_found");
  const items: ImportItem[] = [];
  const seen = new Set<number>();
  for (const listed of result.entries) {
    // Custom lists repeat most of the status lists.
    if (listed.media && seen.has(listed.media.id)) continue;
    let entry: ImportedEntry;
    try {
      entry = fromAniList(listed);
    } catch (error) {
      console.error("Could not read an AniList entry", error);
      const ref = `anilist:${listed.media?.id ?? "unknown"}`;
      items.push({ skipped: { ref, title: "Unknown", reason: "failed" } });
      continue;
    }
    seen.add(listed.media.id);
    const anime = await store(listed.media);
    items.push(anime === "failed" ? { skipped: skip(entry, "failed") } : { anime, entry });
  }
  return { items, hasNextChunk: result.hasNextChunk };
}
fetchAniListChunk.maxRetries = OUTAGE_RETRIES;

export async function resolveMalIds(malIds: number[]): Promise<Record<number, AnimeRef>> {
  "use step";
  const rows = await getDb()
    .select({ id: anime.id, episodes: anime.episodes, malId: anime.malId })
    .from(anime)
    .where(inArray(anime.malId, malIds));
  return Object.fromEntries(rows.map(({ malId, ...ref }) => [malId, ref]));
}

export async function fetchAndStoreByMalIds(
  malIds: number[],
): Promise<Record<number, StoredAnime>> {
  "use step";
  const found: Record<number, StoredAnime> = {};
  for (const media of await withAniList((client) => client.getMediaByMalIds(malIds))) {
    if (media.idMal !== null) found[media.idMal] = await store(media);
  }
  return found;
}
fetchAndStoreByMalIds.maxRetries = OUTAGE_RETRIES;

/**
 * All or nothing, together with the job's progress: running it again after a failure, or
 * after a success nobody heard of, neither repeats nor loses anything.
 */
export async function mergeBatch(
  jobId: string,
  userId: string,
  items: ImportItem[],
  /** Entries in the batches before this one. */
  done: number,
): Promise<void> {
  "use step";
  await getDb().transaction(async (tx) => {
    // Saving favourites and deleting the account lock the user first too: in another order,
    // each could end up waiting for the other.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("no key update");
    const processed = await lockProgress(tx, jobId);
    if (processed === null) throw new FatalError(`Import ${jobId} is no longer active`);
    if (processed > done) return;

    const counts = { added: 0, updated: 0, unchanged: 0 };
    const skipped: SkippedEntry[] = [];
    const wanted: MergeItem[] = [];
    for (const item of items) {
      if ("skipped" in item) skipped.push(item.skipped);
      else if (item.anime) wanted.push({ anime: item.anime, entry: item.entry });
      else skipped.push(skip(item.entry, "not_on_anilist"));
    }
    // Nested, so that what the database rejects does not undo the rest.
    const merge = async (some: MergeItem[]) => {
      const merged = await tx.transaction((part) => mergeImportedEntries(part, userId, some));
      counts.added += merged.added;
      counts.updated += merged.updated;
      counts.unchanged += merged.unchanged;
    };
    try {
      await merge(wanted);
    } catch (error) {
      if (!isBadData(error)) throw error;
      // One of them is to blame: one by one, only that one is left out.
      console.warn(`Import ${jobId} goes one by one for a batch`, error);
      for (const item of wanted) {
        try {
          await merge([item]);
        } catch (error) {
          if (!isBadData(error)) throw error;
          console.error(`Import ${jobId} could not merge anime ${item.anime.id}`, error);
          skipped.push(skip(item.entry, "failed"));
        }
      }
    }
    await recordProgress(tx, jobId, { processed: items.length, ...counts, skipped });
  });
}
