"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { MAX_FAVORITES } from "@/lib/favorites";
import { requireUserId, UnauthorizedError } from "@/server/auth/session";
import { InvalidFavoritesError, setFavorites } from "@/server/profiles/favorites";
import { setProfileVisibility } from "@/server/profiles/service";

export type ProfileActionResult =
  | { ok: true }
  | { ok: false; error: "unauthorized" | "invalid" | "not_found" | "unexpected" };

const favoritesSchema = z.array(z.number().int().positive().max(2_147_483_647)).max(MAX_FAVORITES);

/** Runs `change` for the signed-in user; like the list actions, never throws to the client. */
async function run<T>(
  schema: z.ZodType<T>,
  input: unknown,
  change: (userId: string, value: T) => Promise<boolean>,
): Promise<ProfileActionResult> {
  try {
    const userId = await requireUserId();
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "invalid" };
    if (!(await change(userId, parsed.data))) return { ok: false, error: "not_found" };
    revalidatePath("/u/[username]", "page");
    revalidatePath("/settings");
    return { ok: true };
  } catch (error) {
    if (error instanceof UnauthorizedError) return { ok: false, error: "unauthorized" };
    if (error instanceof InvalidFavoritesError) return { ok: false, error: "invalid" };
    console.error("Profile action failed", error);
    return { ok: false, error: "unexpected" };
  }
}

export async function setVisibilityAction(isPublic: boolean): Promise<ProfileActionResult> {
  return run(z.boolean(), isPublic, (userId, value) =>
    setProfileVisibility(getDb(), userId, value),
  );
}

/** Replaces all favourites with `animeIds`, in that order. */
export async function saveFavoritesAction(animeIds: number[]): Promise<ProfileActionResult> {
  return run(favoritesSchema, animeIds, async (userId, ids) => {
    await setFavorites(getDb(), userId, ids);
    return true;
  });
}
