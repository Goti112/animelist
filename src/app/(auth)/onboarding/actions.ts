"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { requireUserId } from "@/server/auth/session";
import { createProfile } from "@/server/profiles/service";

const MESSAGES = {
  taken: "That username is taken",
  length: "Use between 3 and 20 characters",
  chars: "Use only letters, numbers and underscores",
  reserved: "That username is reserved",
} as const;

export async function chooseUsername(_prev: string | null, form: FormData): Promise<string | null> {
  const userId = await requireUserId();
  const result = await createProfile(getDb(), userId, String(form.get("username") ?? ""));
  if (!result.ok) return MESSAGES[result.reason];
  redirect("/list");
}
