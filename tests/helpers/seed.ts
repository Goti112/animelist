import type { Db } from "@/db/client";
import { anime, type NewAnime, user } from "@/db/schema";

export async function addUser(db: Db, id: string) {
  await db.insert(user).values({ id, name: id, email: `${id}@test.dev` });
}

let nextAnilistId = 1;

export async function addAnime(
  db: Db,
  episodes: number | null,
  extra: Partial<NewAnime> = {},
): Promise<number> {
  const anilistId = nextAnilistId++;
  const [row] = await db
    .insert(anime)
    .values({ anilistId, titleRomaji: `Show ${anilistId}`, episodes, syncedAt: new Date(), ...extra })
    .returning();
  return row.id;
}
