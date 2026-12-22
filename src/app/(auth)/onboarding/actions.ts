"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { nextPath } from "@/lib/next-path";
import { USERNAME_ERRORS } from "@/lib/username";
import { requireUserId } from "@/server/auth/session";
import { createProfile } from "@/server/profiles/service";

export async function chooseUsername(_prev: string | null, form: FormData): Promise<string | null> {
  const userId = await requireUserId();
  const result = await createProfile(getDb(), userId, String(form.get("username") ?? ""));
  if (!result.ok) return USERNAME_ERRORS[result.reason];
  // The header has just gained a name.
  revalidatePath("/", "layout");
  redirect(nextPath(String(form.get("search") ?? "")) ?? "/list");
}
