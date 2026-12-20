import frieren from "../../../tests/anilist/fixtures/frieren.json";
import onePiece from "../../../tests/anilist/fixtures/one-piece.json";
import type { AniListClient, AniListMedia } from "./client";

const MEDIA: AniListMedia[] = [frieren, onePiece];

/** Serves recorded AniList responses; used by e2e tests through `ANILIST_MOCK=1`. */
export function createFixtureAniListClient(): AniListClient {
  return {
    async getMedia(anilistId) {
      return MEDIA.find((m) => m.id === anilistId) ?? null;
    },
    async search(query, perPage = 10) {
      const needle = query.toLowerCase();
      return MEDIA.filter((m) =>
        Object.values(m.title).some((title) => title?.toLowerCase().includes(needle)),
      ).slice(0, perPage);
    },
    async getSeason(season, year, page) {
      const media = MEDIA.filter((m) => m.season === season && m.seasonYear === year);
      return { media: page === 1 ? media : [], hasNextPage: false };
    },
  };
}
