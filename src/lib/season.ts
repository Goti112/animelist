import type { Season } from "@/server/anilist/client";

const NAMES: Record<Season, string> = {
  WINTER: "Winter",
  SPRING: "Spring",
  SUMMER: "Summer",
  FALL: "Fall",
};

export const seasonLabel = (season: Season, year: number) => `${NAMES[season]} ${year}`;

export const isSeason = (value: unknown): value is Season =>
  typeof value === "string" && Object.hasOwn(NAMES, value);

const FORMATS: Record<string, string> = {
  TV: "TV",
  TV_SHORT: "TV short",
  MOVIE: "Film",
  SPECIAL: "Special",
  OVA: "OVA",
  ONA: "ONA",
  MUSIC: "Music video",
};

export const formatLabel = (format: string | null) =>
  format === null ? null : (FORMATS[format] ?? format);
