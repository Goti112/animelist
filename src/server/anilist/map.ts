import type { NewAnime } from "@/db/schema";
import type { AniListMedia } from "./client";

export interface MappedAnime {
  anime: NewAnime;
  genres: string[];
  studios: { anilistId: number; name: string }[];
}

function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function mapMedia(m: AniListMedia): MappedAnime {
  const { romaji, english, native } = m.title;
  return {
    anime: {
      anilistId: m.id,
      malId: m.idMal,
      titleRomaji: romaji ?? english ?? native ?? "Untitled",
      titleEnglish: english,
      titleNative: native,
      format: m.format,
      status: m.status,
      episodes: m.episodes,
      durationMin: m.duration,
      season: m.season,
      seasonYear: m.seasonYear,
      coverUrl: m.coverImage?.extraLarge ?? m.coverImage?.large ?? null,
      bannerUrl: m.bannerImage,
      description: m.description === null ? null : plainText(m.description),
      averageScore: m.averageScore,
      isAdult: m.isAdult ?? false,
      popularity: m.popularity,
      nextAiringAt: m.nextAiringEpisode && new Date(m.nextAiringEpisode.airingAt * 1000),
      nextAiringEpisode: m.nextAiringEpisode?.episode ?? null,
      syncedAt: new Date(),
    },
    genres: m.genres,
    studios: m.studios.nodes
      .filter((s) => s.isAnimationStudio)
      .map((s) => ({ anilistId: s.id, name: s.name })),
  };
}
