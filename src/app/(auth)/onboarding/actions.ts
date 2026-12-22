"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { nextPath, withNext } from "@/lib/next-path";
import { USERNAME_ERRORS } from "@/lib/username";
import { getUserId } from "@/server/auth/session";
import { createProfile } from "@/server/profiles/service";

export type UsernameProblem = { message: string; typed: string } | null;

export async function chooseUsername(
  _prev: UsernameProblem,
  form: FormData,
): Promise<UsernameProblem> {
  const next = nextPath(String(form.get("search") ?? ""));
  const userId = await getUserId();
  if (!userId) redirect(withNext("/sign-in", next));
  const typed = String(form.get("username") ?? "");
  const result = await createProfile(getDb(), userId, typed);
  if (!result.ok) return { message: USERNAME_ERRORS[result.reason], typed };
  // The header has just gained a name.
  revalidatePath("/", "layout");
  redirect(next ?? "/list");
}
