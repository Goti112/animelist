import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { animeGenres, genres, type NewAnime } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import {
  getAiringThisWeek,
  getGenreShows,
  getGenres,
  getSeasonShows,
  shiftSeason,
} from "@/server/catalog/browse";
import { addShow } from "../helpers/people";

const NOW = new Date("2026-12-22T12:00:00Z");
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000);

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

const titles = (shows: { titleRomaji: string }[]) => shows.map((s) => s.titleRomaji);

describe("getAiringThisWeek", () => {
  const airing = (title: string, inHours: number, extra: Partial<NewAnime> = {}) =>
    addShow(db, title, { nextAiringAt: hours(inHours), nextAiringEpisode: 5, ...extra });
  const week = () => getAiringThisWeek(db, NOW);

  it("lists the coming 7 days in order", async () => {
    await airing("Later", 100);
    await airing("Soon", 2);
    await airing("Next month", 24 * 30);
    await airing("Adult", 3, { isAdult: true });
    await addShow(db, "No date");
    expect(titles(await week())).toEqual(["Soon", "Later"]);
  });

  it("moves an episode that has aired since the last sync to next week", async () => {
    await airing("Aired", -3);
    await airing("Soon", 2);
    const shows = await week();
    expect(titles(shows)).toEqual(["Soon", "Aired"]);
    expect(shows[1]).toMatchObject({ nextAiringAt: hours(-3 + 168), nextAiringEpisode: 6 });
  });

  it("does not make up episodes past the last, nor for shows long gone", async () => {
    await airing("Finale aired", -3, { nextAiringEpisode: 12 });
    await airing("Stale", -24 * 20);
    expect(await week()).toEqual([]);
  });
});

describe("getSeasonShows", () => {
  it("lists a season, the best known first", async () => {
    const fall = { season: "FALL", seasonYear: 2026 };
    await addShow(db, "Unknown", fall);
    await addShow(db, "Small", { ...fall, popularity: 5 });
    await addShow(db, "Big", { ...fall, popularity: 500 });
    await addShow(db, "Adult", { ...fall, popularity: 900, isAdult: true });
    await addShow(db, "Older", { season: "FALL", seasonYear: 2025 });
    await addShow(db, "Summer", { season: "SUMMER", seasonYear: 2026 });
    const { shows, pageCount } = await getSeasonShows(db, { season: "FALL", year: 2026 });
    expect(titles(shows)).toEqual(["Big", "Small", "Unknown"]);
    expect(pageCount).toBe(1);
    const limited = await getSeasonShows(db, { season: "FALL", year: 2026 }, { pageSize: 2, page: 2 });
    expect(titles(limited.shows)).toEqual(["Unknown"]);
    expect(limited).toMatchObject({ page: 2, pageCount: 2 });
  });
});

describe("shiftSeason", () => {
  it("crosses the year", () => {
    expect(shiftSeason({ season: "FALL", year: 2026 }, 1)).toEqual({ season: "WINTER", year: 2027 });
    expect(shiftSeason({ season: "WINTER", year: 2027 }, -1)).toEqual({ season: "FALL", year: 2026 });
    expect(shiftSeason({ season: "SPRING", year: 2026 }, 1)).toEqual({ season: "SUMMER", year: 2026 });
  });
});

describe("genres", () => {
  it("lists a genre's shows by its address, best known first and without adult ones", async () => {
    const [slice, drama, adultOnly] = await db
      .insert(genres)
      .values([{ name: "Slice of Life" }, { name: "Drama" }, { name: "Hentai" }])
      .returning();
    const tag = async (title: string, genreId: number, extra: Partial<NewAnime> = {}) =>
      db.insert(animeGenres).values({ animeId: await addShow(db, title, extra), genreId });
    await tag("Small", slice.id, { popularity: 1 });
    await tag("Big", slice.id, { popularity: 9 });
    await tag("Adult", slice.id, { isAdult: true });
    await tag("Sad", drama.id);
    await tag("Only for adults", adultOnly.id, { isAdult: true });

    expect(await getGenres(db)).toEqual([
      { name: "Drama", slug: "drama" },
      { name: "Slice of Life", slug: "slice-of-life" },
    ]);
    const found = await getGenreShows(db, "slice-of-life", { pageSize: 1, page: 2 });
    expect(found).toMatchObject({ name: "Slice of Life", page: 2, pageCount: 2 });
    expect(titles(found!.shows)).toEqual(["Small"]);
    expect(await getGenreShows(db, "hentai")).toBeNull();
    expect(await getGenreShows(db, "nope")).toBeNull();
    expect(await getGenreShows(db, "\0")).toBeNull();
  });
});
