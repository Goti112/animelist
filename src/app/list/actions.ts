"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { type ListEntry, listStatus, type ListStatus } from "@/db/schema";
import { SCORE_CATEGORIES, type ScoreCategory } from "@/lib/scores";
import { getUserId, requireUserId, UnauthorizedError } from "@/server/auth/session";
import { InvalidScoreError } from "@/server/list/score";
import {
  addToList,
  AnimeNotFoundError,
  incrementProgress,
  InvalidDateError,
  InvalidProgressError,
  pickPlanned,
  removeFromList,
  setCategoryScores,
  setDates,
  setProgress,
  setScore,
  setStatus,
} from "@/server/list/service";

export type ActionError = "unauthorized" | "invalid" | "not_found" | "unexpected";
export type ActionResult = { ok: true; entry: ListEntry | null } | { ok: false; error: ActionError };

const animeIdSchema = z.number().int().positive().max(2_147_483_647);
const statusSchema = z.enum(listStatus.enumValues);
const categorySchema = z.enum(SCORE_CATEGORIES);

const dateSchema = z.enum(["startedAt", "finishedAt"]);
export type EntryDate = z.infer<typeof dateSchema>;

class InvalidInputError extends Error {}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new InvalidInputError();
  return result.data;
}

/**
 * Checks the session and the input, runs `mutate` for the signed-in user, and turns every
 * failure into an error code: actions never throw to the client. `mutate` resolving to null
 * means the show is not on the user's list.
 */
async function run(
  rawAnimeId: unknown,
  mutate: (userId: string, animeId: number) => Promise<ListEntry | null>,
): Promise<ActionResult> {
  try {
    const userId = await requireUserId();
    const animeId = parse(animeIdSchema, rawAnimeId);
    const entry = await mutate(userId, animeId);
    if (!entry) return { ok: false, error: "not_found" };
    revalidatePath("/list");
    revalidatePath("/anime/[anilistId]", "page");
    return { ok: true, entry };
  } catch (error) {
    if (error instanceof UnauthorizedError) return { ok: false, error: "unauthorized" };
    if (
      error instanceof InvalidInputError ||
      error instanceof InvalidScoreError ||
      error instanceof InvalidProgressError ||
      error instanceof InvalidDateError
    ) {
      return { ok: false, error: "invalid" };
    }
    if (error instanceof AnimeNotFoundError) return { ok: false, error: "not_found" };
    console.error("List action failed", error);
    return { ok: false, error: "unexpected" };
  }
}

export async function addToListAction(animeId: number, status?: ListStatus): Promise<ActionResult> {
  return run(animeId, (userId, id) =>
    addToList(getDb(), userId, id, parse(statusSchema.optional(), status)),
  );
}

export async function incrementAction(animeId: number): Promise<ActionResult> {
  return run(animeId, (userId, id) => incrementProgress(getDb(), userId, id));
}

export async function setStatusAction(animeId: number, status: string): Promise<ActionResult> {
  return run(animeId, (userId, id) => setStatus(getDb(), userId, id, parse(statusSchema, status)));
}

export async function setScoreAction(animeId: number, score: unknown): Promise<ActionResult> {
  return run(animeId, (userId, id) => setScore(getDb(), userId, id, score));
}

export async function setProgressAction(animeId: number, progress: number): Promise<ActionResult> {
  return run(animeId, (userId, id) =>
    setProgress(getDb(), userId, id, parse(z.number(), progress)),
  );
}

export async function setCategoryScoreAction(
  animeId: number,
  category: ScoreCategory,
  score: unknown,
): Promise<ActionResult> {
  return run(animeId, (userId, id) =>
    setCategoryScores(getDb(), userId, id, { [parse(categorySchema, category)]: score }),
  );
}

/** `date` as YYYY-MM-DD, or null to clear it. */
export async function setDateAction(
  animeId: number,
  which: EntryDate,
  date: string | null,
): Promise<ActionResult> {
  return run(animeId, (userId, id) =>
    setDates(getDb(), userId, id, { [parse(dateSchema, which)]: date }),
  );
}

/** Succeeds with `entry: null`, also when the show was not on the list. */
export async function removeAction(animeId: number): Promise<ActionResult> {
  const result = await run(animeId, async (userId, id) => {
    await removeFromList(getDb(), userId, id);
    return {} as ListEntry;
  });
  return result.ok ? { ok: true, entry: null } : result;
}

/** Opens one of the shows they plan to watch, for when choosing is the hard part. */
export async function pickPlannedAction(): Promise<void> {
  const userId = await getUserId();
  if (!userId) redirect("/sign-in?next=%2Flist%3Fstatus%3Dplanning");
  const anilistId = await pickPlanned(getDb(), userId);
  redirect(anilistId ? `/anime/${anilistId}` : "/list?status=planning");
}
