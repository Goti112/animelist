import { gunzipSync } from "node:zlib";
import { XMLParser } from "fast-xml-parser";
import type { ListStatus } from "@/db/schema";
import type { AniListListEntry, FuzzyDate } from "@/server/anilist/client";

export const MAX_EXPORT_BYTES = 4 * 1024 * 1024;
export const MAX_EXPORT_UNZIPPED_BYTES = 40 * 1024 * 1024;

/** One list entry from any source, in our terms. Dates are `YYYY-MM-DD`. */
export interface ImportedEntry {
  malId: number | null;
  anilistId: number | null;
  title: string;
  status: ListStatus;
  progress: number;
  scoreX10: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}

/** An item of MAL API v2 `GET /users/{name}/animelist?fields=list_status`. */
export interface MalApiListItem {
  node: { id: number; title: string };
  list_status: {
    status: string;
    score: number;
    num_episodes_watched: number;
    is_rewatching: boolean;
    start_date?: string;
    finish_date?: string;
  };
}

export class InvalidImportFileError extends Error {
  override name = "InvalidImportFileError";
  constructor(readonly reason: "not_mal_export" | "manga_export" | "too_large" | "empty") {
    super(`Invalid import file: ${reason}`);
  }
}

const MAL_STATUSES: Record<string, ListStatus> = {
  watching: "watching",
  completed: "completed",
  on_hold: "paused",
  dropped: "dropped",
  plan_to_watch: "planning",
};

const MAL_EXPORT_STATUSES: Record<string, ListStatus> = {
  Watching: "watching",
  Completed: "completed",
  "On-Hold": "paused",
  Dropped: "dropped",
  "Plan to Watch": "planning",
};

const ANILIST_STATUSES: Record<AniListListEntry["status"], ListStatus> = {
  CURRENT: "watching",
  COMPLETED: "completed",
  PAUSED: "paused",
  DROPPED: "dropped",
  PLANNING: "planning",
  REPEATING: "completed",
};

/** A `YYYY-MM-DD` that names a real day, or null (incomplete dates and `0000-00-00` too). */
function completeDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}

function fuzzyDate({ year, month, day }: FuzzyDate): string | null {
  if (!year || !month || !day) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return completeDate(`${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`);
}

const wholeOrZero = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 ? (n as number) : 0);

/** MAL scores are whole numbers 1–10; 0 means none. */
function malScore(score: unknown): number | null {
  const n = Number(score);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n * 10 : null;
}

export function fromMalApi({ node, list_status: s }: MalApiListItem): ImportedEntry {
  return {
    malId: node.id,
    anilistId: null,
    title: node.title,
    status: s.is_rewatching ? "completed" : (MAL_STATUSES[s.status] ?? "planning"),
    progress: wholeOrZero(s.num_episodes_watched),
    scoreX10: malScore(s.score),
    startedAt: completeDate(s.start_date),
    finishedAt: completeDate(s.finish_date),
  };
}

/** AniList scores arrive on 0–10 with decimals: rounded to the nearest 0.5, clamped to 1–10. */
function aniListScore(score: number): number | null {
  if (!(score > 0)) return null;
  return Math.min(100, Math.max(10, Math.round(score * 2) * 5));
}

export function fromAniList(entry: AniListListEntry): ImportedEntry {
  const { media } = entry;
  return {
    malId: media.idMal,
    anilistId: media.id,
    title: media.title.english ?? media.title.romaji ?? media.title.native ?? String(media.id),
    status: ANILIST_STATUSES[entry.status] ?? "planning",
    progress: wholeOrZero(entry.progress),
    scoreX10: aniListScore(entry.score),
    startedAt: fuzzyDate(entry.startedAt),
    finishedAt: fuzzyDate(entry.completedAt),
  };
}

function unzipIfNeeded(file: Uint8Array): Buffer {
  const isGzip = file[0] === 0x1f && file[1] === 0x8b;
  if (!isGzip) return Buffer.from(file);
  try {
    return gunzipSync(file, { maxOutputLength: MAX_EXPORT_UNZIPPED_BYTES });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ERR_BUFFER_TOO_LARGE") throw new InvalidImportFileError("too_large");
    throw new InvalidImportFileError("not_mal_export");
  }
}

// Entities stay unexpanded, so a DOCTYPE cannot inject or blow up content.
const parser = new XMLParser({
  processEntities: false,
  parseTagValue: false,
  isArray: (name) => name === "anime",
});

type ExportFields = Record<string, unknown>;

/** Reads MyAnimeList's anime export, plain or gzipped. */
export function parseMalExport(file: Uint8Array): ImportedEntry[] {
  if (file.byteLength === 0) throw new InvalidImportFileError("empty");
  if (file.byteLength > MAX_EXPORT_BYTES) throw new InvalidImportFileError("too_large");
  const xml = unzipIfNeeded(file).toString("utf8");

  let root: { myanimelist?: { myinfo?: ExportFields; anime?: ExportFields[] } } | undefined;
  try {
    root = parser.parse(xml);
  } catch {
    throw new InvalidImportFileError("not_mal_export");
  }
  const list = root?.myanimelist;
  if (!list || typeof list !== "object" || !list.myinfo) {
    throw new InvalidImportFileError("not_mal_export");
  }
  if (String(list.myinfo.user_export_type) === "2") {
    throw new InvalidImportFileError("manga_export");
  }

  return (list.anime ?? []).flatMap((anime): ImportedEntry[] => {
    const malId = Number(anime.series_animedb_id);
    if (!Number.isInteger(malId) || malId <= 0) return [];
    const rewatching = String(anime.my_rewatching) === "1";
    return [
      {
        malId,
        anilistId: null,
        title: String(anime.series_title ?? malId),
        status: rewatching ? "completed" : (MAL_EXPORT_STATUSES[String(anime.my_status)] ?? "planning"),
        progress: wholeOrZero(Number(anime.my_watched_episodes)),
        scoreX10: malScore(anime.my_score),
        startedAt: completeDate(anime.my_start_date as string | undefined),
        finishedAt: completeDate(anime.my_finish_date as string | undefined),
      },
    ];
  });
}

/** Whether `a` is further along than `b` under the merge rule. */
function isFurther(a: ImportedEntry, b: ImportedEntry): boolean {
  const aDone = a.status === "completed";
  const bDone = b.status === "completed";
  return aDone !== bDone ? aDone : a.progress > b.progress;
}

/** One entry per show (by AniList id, else MAL id), keeping the one furthest along. */
export function dedupeEntries(entries: ImportedEntry[]): ImportedEntry[] {
  const byShow = new Map<string, ImportedEntry>();
  for (const entry of entries) {
    const key = entry.anilistId !== null ? `a${entry.anilistId}` : `m${entry.malId}`;
    const kept = byShow.get(key);
    if (!kept || isFurther(entry, kept)) byShow.set(key, entry);
  }
  return [...byShow.values()];
}
