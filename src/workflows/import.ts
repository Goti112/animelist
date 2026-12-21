import { inArray } from "drizzle-orm";
import { FatalError, getWorkflowMetadata } from "workflow";
import { getDb } from "@/db/client";
import { anime } from "@/db/schema";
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
  markRunning,
  recordProgress,
  setTotal,
  type SkippedEntry,
} from "@/server/import/jobs";
import { mergeImportedEntry } from "@/server/import/merge";
import {
  dedupeEntries,
  fromAniList,
  fromMalApi,
  type ImportedEntry,
} from "@/server/import/normalize";
import { getMalClient, MalListPrivateError, MalUserNotFoundError } from "@/server/mal/client";
import { waitForAniListSlot, withAniList } from "./anilist-budget";

type AnimeRef = { id: number; episodes: number | null };
type ImportItem = { anime: AnimeRef | null; entry: ImportedEntry };

const MERGE_BATCH = 100;
const LOOKUP_BATCH = 500;
/** The most MAL ids AniList takes in one request. */
const ANILIST_BATCH = 50;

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
  const seen = new Set<number | null>();
  for (let chunk = 1; ; chunk++) {
    await waitForAniListSlot();
    const { items, hasNextChunk } = await fetchAniListChunk(externalUsername ?? "", chunk);
    const fresh = items.filter(({ entry }) => !seen.has(entry.anilistId));
    for (const { entry } of fresh) seen.add(entry.anilistId);
    // AniList does not say how long the list is until its last chunk.
    if (!hasNextChunk) await storeTotal(jobId, seen.size);
    await mergeAll(jobId, userId, fresh);
    if (!hasNextChunk) return;
  }
}

async function importByMalIds(jobId: string, { source, userId, externalUsername }: ImportInput) {
  const entries =
    source === "mal" ? await fetchMalList(externalUsername ?? "") : await readPayload(jobId);
  await storeTotal(jobId, entries.length);

  const missing: ImportedEntry[] = [];
  for (const slice of slices(entries, LOOKUP_BATCH)) {
    const known = await resolveMalIds(malIdsOf(slice));
    missing.push(...slice.filter((entry) => !known[entry.malId!]));
    await mergeAll(jobId, userId, withAnime(slice, known).filter((item) => item.anime));
  }
  for (const slice of slices(missing, ANILIST_BATCH)) {
    await waitForAniListSlot();
    const found = await fetchAndStoreByMalIds(malIdsOf(slice));
    await mergeAll(jobId, userId, withAnime(slice, found));
  }
}

async function mergeAll(jobId: string, userId: string, items: ImportItem[]) {
  for (const batch of slices(items, MERGE_BATCH)) await mergeBatch(jobId, userId, batch);
}

function slices<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

const malIdsOf = (entries: ImportedEntry[]) => entries.map((entry) => entry.malId!);

const withAnime = (entries: ImportedEntry[], byMalId: Record<number, AnimeRef>): ImportItem[] =>
  entries.map((entry) => ({ anime: byMalId[entry.malId!] ?? null, entry }));

const DEFINITIVE_CODES = ["user_not_found", "list_private"] as const;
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

async function readPayload(jobId: string): Promise<ImportedEntry[]> {
  "use step";
  return dedupeEntries(await getImportPayload(getDb(), jobId));
}

async function fetchMalList(username: string): Promise<ImportedEntry[]> {
  "use step";
  const client = getMalClient();
  if (!client) throw new FatalError("MAL_CLIENT_ID is not configured");
  try {
    return dedupeEntries((await client.getUserList(username)).map(fromMalApi));
  } catch (error) {
    if (error instanceof MalUserNotFoundError) throw new FatalError("user_not_found");
    if (error instanceof MalListPrivateError) throw new FatalError("list_private");
    throw error;
  }
}

async function store(media: AniListMedia): Promise<AnimeRef> {
  const { id, episodes } = await upsertAnime(getDb(), mapMedia(media));
  return { id, episodes };
}

async function fetchAniListChunk(
  username: string,
  chunk: number,
): Promise<{ items: ImportItem[]; hasNextChunk: boolean }> {
  "use step";
  const result = await withAniList((client) => client.getUserListChunk(username, chunk));
  if (!result) throw new FatalError("user_not_found");
  const items: ImportItem[] = [];
  for (const entry of result.entries) {
    items.push({ anime: await store(entry.media), entry: fromAniList(entry) });
  }
  return { items, hasNextChunk: result.hasNextChunk };
}

export async function resolveMalIds(malIds: number[]): Promise<Record<number, AnimeRef>> {
  "use step";
  const rows = await getDb()
    .select({ id: anime.id, episodes: anime.episodes, malId: anime.malId })
    .from(anime)
    .where(inArray(anime.malId, malIds));
  return Object.fromEntries(rows.map(({ malId, ...ref }) => [malId, ref]));
}

export async function fetchAndStoreByMalIds(malIds: number[]): Promise<Record<number, AnimeRef>> {
  "use step";
  const found: Record<number, AnimeRef> = {};
  for (const media of await withAniList((client) => client.getMediaByMalIds(malIds))) {
    if (media.idMal !== null) found[media.idMal] = await store(media);
  }
  return found;
}

export async function mergeBatch(
  jobId: string,
  userId: string,
  items: ImportItem[],
): Promise<void> {
  "use step";
  const counts = { added: 0, updated: 0, unchanged: 0 };
  const skipped: SkippedEntry[] = [];
  for (const { anime, entry } of items) {
    const skip = (reason: SkippedEntry["reason"]) =>
      skipped.push({
        ref: entry.anilistId === null ? `mal:${entry.malId}` : `anilist:${entry.anilistId}`,
        title: entry.title,
        reason,
      });
    if (!anime) {
      skip("not_on_anilist");
      continue;
    }
    try {
      counts[await mergeImportedEntry(getDb(), userId, anime, entry)]++;
    } catch (error) {
      console.error(`Import ${jobId} could not merge anime ${anime.id}`, error);
      skip("failed");
    }
  }
  await recordProgress(getDb(), jobId, { processed: items.length, ...counts, skipped });
}
