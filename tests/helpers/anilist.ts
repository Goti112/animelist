import type { AniListClient } from "@/server/anilist/client";

const notUsed = () => Promise.reject(new Error("not used by this test"));

/** Every AniListClient method failing; spread it and override the ones a test needs. */
export const unusedAniList: AniListClient = {
  getMedia: notUsed,
  search: notUsed,
  getSeason: notUsed,
  getReleasing: notUsed,
  getUserListChunk: notUsed,
  getMediaByMalIds: notUsed,
  getCatalogPage: notUsed,
};
