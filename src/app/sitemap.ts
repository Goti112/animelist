import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getGenres, shiftSeason } from "@/server/catalog/browse";
import { currentSeason } from "@/server/catalog/season";

/** The next season and the last three years. Profiles are left for their owners to share. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const base = process.env.BETTER_AUTH_URL ?? "";
  const current = currentSeason(new Date());
  const seasons = Array.from({ length: 13 }, (_, i) => shiftSeason(current, 1 - i));
  const genres = await getGenres(getDb());
  return [
    ...["", "/season", "/search"],
    ...seasons.map(({ season, year }) => `/season/${year}/${season.toLowerCase()}`),
    ...genres.map(({ slug }) => `/genre/${slug}`),
  ].map((path) => ({ url: `${base}${path}` }));
}
