import { cacheLife } from "next/cache";
import { getDb } from "@/db/client";
import { getBestKnown } from "./browse";

/** Read once an hour for everyone: crawlers go from show to show through the suggestions. */
export async function getSuggestable() {
  "use cache: remote";
  cacheLife("hours");
  return getBestKnown(getDb());
}
