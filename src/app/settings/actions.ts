"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { USERNAME_ERRORS } from "@/lib/username";
import { requireUserId, UnauthorizedError } from "@/server/auth/session";
import { renameProfile } from "@/server/profiles/service";

export type RenameState = null | { ok: boolean; message: string };

export async function renameAction(_prev: RenameState, form: FormData): Promise<RenameState> {
  try {
    const userId = await requireUserId();
    const result = await renameProfile(getDb(), userId, String(form.get("username") ?? ""));
    if (!result.ok) return { ok: false, message: USERNAME_ERRORS[result.reason] };
    // The name is in the header of every page.
    revalidatePath("/", "layout");
    return { ok: true, message: "Saved" };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return { ok: false, message: "Your session has ended. Sign in again." };
    }
    console.error("Could not rename a profile", error);
    return { ok: false, message: "Couldn't save. Please try again." };
  }
}
