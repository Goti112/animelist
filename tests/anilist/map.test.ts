import { describe, expect, it } from "vitest";
import { mapMedia } from "@/server/anilist/map";
import finished from "./fixtures/frieren.json";
import airing from "./fixtures/one-piece.json";

describe("mapMedia", () => {
  it("maps a finished show", () => {
    const { anime, genres } = mapMedia(finished);
    expect(anime).toMatchObject({
      anilistId: 154587,
      malId: 52991,
      titleRomaji: "Sousou no Frieren",
      format: "TV",
      status: "FINISHED",
      episodes: 28,
      durationMin: 24,
      season: "FALL",
      seasonYear: 2023,
      coverUrl: finished.coverImage.extraLarge,
      bannerUrl: finished.bannerImage,
      averageScore: finished.averageScore,
      nextAiringAt: null,
      nextAiringEpisode: null,
    });
    expect(genres).toEqual(finished.genres);
    expect(anime.isAdult).toBe(false);
    expect(mapMedia({ ...finished, isAdult: true }).anime.isAdult).toBe(true);
  });

  it("keeps only animation studios", () => {
    expect(mapMedia(finished).studios).toEqual([{ anilistId: 11, name: "MADHOUSE" }]);
  });

  it("maps an airing show with an unknown episode count", () => {
    const { anime } = mapMedia(airing);
    expect(anime.episodes).toBeNull();
    expect(anime.nextAiringAt).toEqual(new Date(airing.nextAiringEpisode.airingAt * 1000));
    expect(anime.nextAiringEpisode).toBe(airing.nextAiringEpisode.episode);
  });

  it("strips HTML from real descriptions", () => {
    expect(mapMedia(finished).anime.description).not.toContain("<");
    expect(mapMedia(airing).anime.description).not.toContain("<");
  });

  it("turns <br> into newlines, leaving at most one blank line and other text alone", () => {
    const description = "One<br>two <i>three</i> <3<br><br>\n<br />four";
    expect(mapMedia({ ...finished, description }).anime.description).toBe(
      "One\ntwo three <3\n\nfour",
    );
  });

  it("falls back to another title when romaji is missing", () => {
    const title = { romaji: null, english: "English", native: "Native" };
    expect(mapMedia({ ...finished, title }).anime.titleRomaji).toBe("English");
  });
});
