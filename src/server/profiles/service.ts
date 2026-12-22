import { eq } from "drizzle-orm";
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
