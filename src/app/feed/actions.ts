"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { requireUserId, UnauthorizedError } from "@/server/auth/session";
import { follow, removeFollower, unfollow } from "@/server/social/follows";

export type FollowResult =
  | { ok: true }
  | { ok: false; error: "unauthorized" | "invalid" | "not_found" | "unexpected" };

const usernameSchema = z.string().min(1).max(50);

async function run(
  input: unknown,
  change: (userId: string, username: string) => Promise<boolean>,
): Promise<FollowResult> {
  try {
    const userId = await requireUserId();
    const username = usernameSchema.safeParse(input);
    if (!username.success) return { ok: false, error: "invalid" };
    if (!(await change(userId, username.data))) return { ok: false, error: "not_found" };
    revalidatePath("/feed");
    revalidatePath("/u/[username]", "page");
    revalidatePath("/u/[username]/followers", "page");
    revalidatePath("/u/[username]/following", "page");
    return { ok: true };
  } catch (error) {
    if (error instanceof UnauthorizedError) return { ok: false, error: "unauthorized" };
    console.error("Follow action failed", error);
    return { ok: false, error: "unexpected" };
  }
}

export async function followAction(username: string): Promise<FollowResult> {
  return run(username, (userId, name) => follow(getDb(), userId, name));
}

export async function unfollowAction(username: string): Promise<FollowResult> {
  return run(username, async (userId, name) => {
    await unfollow(getDb(), userId, name);
    return true;
  });
}

export async function removeFollowerAction(username: string): Promise<FollowResult> {
  return run(username, async (userId, name) => {
    await removeFollower(getDb(), userId, name);
    return true;
  });
}
