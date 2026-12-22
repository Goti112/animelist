import { cacheLife } from "next/cache";
import { getDb } from "@/db/client";
import { findSimilar } from "./browse";

/** Worked out once a day for everyone: crawlers go from show to show through these. */
export async function getSimilarIds(animeId: number): Promise<number[]> {
  "use cache: remote";
  cacheLife("days");
  return findSimilar(getDb(), animeId);
}
