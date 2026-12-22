import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listEntries, type NewAnime, profiles } from "@/db/schema";
import { createProfile } from "@/server/profiles/service";
import { addAnime, addUser } from "./seed";

/** Users whose id is `id-<username>`, each with a public profile. */
export async function addPeople(db: Db, ...usernames: string[]) {
  for (const username of usernames) {
    await addUser(db, `id-${username}`);
    await createProfile(db, `id-${username}`, username);
  }
}

export const makePrivate = (db: Db, username: string) =>
  db.update(profiles).set({ isPublic: false }).where(eq(profiles.username, username));

export const addShow = (db: Db, title: string, extra: Partial<NewAnime> = {}) =>
  addAnime(db, 12, { titleRomaji: title, ...extra });

/** Puts a show on someone's list. */
export async function list(
  db: Db,
  username: string,
  animeId: number,
  entry: Partial<typeof listEntries.$inferInsert> = {},
) {
  await db
    .insert(listEntries)
    .values({ userId: `id-${username}`, animeId, status: "completed", ...entry });
}
