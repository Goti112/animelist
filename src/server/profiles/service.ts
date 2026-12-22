import { and, eq, ne, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { profiles } from "@/db/schema";
import { validateUsername } from "./username";

export type CreateProfileResult =
  | { ok: true }
  | { ok: false; reason: "taken" | "length" | "chars" | "reserved" };

export async function createProfile(
  db: Db,
  userId: string,
  rawUsername: string,
): Promise<CreateProfileResult> {
  const checked = validateUsername(rawUsername);
  if (!checked.ok) return checked;
  // Relies on the unique index on the (already lowercased) username.
  const inserted = await db
    .insert(profiles)
    .values({ userId, username: checked.username })
    .onConflictDoNothing()
    .returning({ userId: profiles.userId });
  return inserted.length ? { ok: true } : { ok: false, reason: "taken" };
}

export async function getProfileByUserId(db: Db, userId: string) {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  return row ?? null;
}

export async function getProfileByUsername(db: Db, username: string) {
  if (username.includes("\0")) return null;
  const [row] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.username, username.trim().toLowerCase()));
  return row ?? null;
}

/** False when the user has no profile yet. */
export async function setProfileVisibility(
  db: Db,
  userId: string,
  isPublic: boolean,
): Promise<boolean> {
  const updated = await db
    .update(profiles)
    .set({ isPublic })
    .where(eq(profiles.userId, userId))
    .returning({ userId: profiles.userId });
  return updated.length > 0;
}

/** The old name is free for anyone at once, and links to it stop working. */
export async function renameProfile(
  db: Db,
  userId: string,
  rawUsername: string,
): Promise<CreateProfileResult> {
  const checked = validateUsername(rawUsername);
  if (!checked.ok) return checked;
  const others = alias(profiles, "others");
  const isFree = notExists(
    db
      .select({ one: sql`1` })
      .from(others)
      .where(and(eq(others.username, checked.username), ne(others.userId, userId))),
  );
  try {
    const renamed = await db
      .update(profiles)
      .set({ username: checked.username })
      .where(and(eq(profiles.userId, userId), isFree))
      .returning({ userId: profiles.userId });
    return renamed.length ? { ok: true } : { ok: false, reason: "taken" };
  } catch (error) {
    // Someone took it between the check and the write.
    const { code } = ((error as { cause?: unknown }).cause ?? error) as { code?: string };
    if (code === "23505") return { ok: false, reason: "taken" };
    throw error;
  }
}
