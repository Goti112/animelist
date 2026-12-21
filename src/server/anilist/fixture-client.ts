import frieren from "../../../tests/anilist/fixtures/frieren.json" with { type: "json" };
import onePiece from "../../../tests/anilist/fixtures/one-piece.json" with { type: "json" };
import userList from "../../../tests/import/fixtures/anilist-user-list.json" with { type: "json" };
import type { AniListClient, AniListListEntry, AniListMedia } from "./client";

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
    async getUserListChunk(username, chunk) {
      if (username !== "fixture_user") return null;
      const entries = userList.entries as AniListListEntry[];
      return { entries: chunk === 1 ? entries : [], hasNextChunk: false };
    },
    async getMediaByMalIds(malIds) {
      return MEDIA.filter((m) => m.idMal !== null && malIds.includes(m.idMal));
    },
    async getCatalogPage(year, page) {
      const media = MEDIA.filter((m) => m.seasonYear === year);
      return { media: page === 1 ? media : [], hasNextPage: false };
    },
  };
}
