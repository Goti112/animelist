import { describe, expect, it } from "vitest";
import { timeAgo, timeUntil } from "@/lib/dates";
import { groupByDay } from "@/lib/week";

const show = (airsAt: string) => ({ airsAt, episode: 2 });
const NOW = new Date("2026-12-22T23:30:00Z"); // a Tuesday

describe("groupByDay", () => {
  it("uses the date and time of the reader's zone", () => {
    const shows = [show("2026-12-23T00:30:00Z")];
    const utc = groupByDay(shows, NOW, "UTC");
    expect(utc.map((d) => d.label).slice(0, 2)).toEqual(["Tuesday", "Wednesday"]);
    expect(utc[1].items).toEqual([
      { show: shows[0], time: "00:30", episode: 2, aired: false },
    ]);

    const madrid = groupByDay(shows, NOW, "Europe/Madrid");
    expect(madrid[0].label).toBe("Wednesday");
    expect(madrid[0].items[0].time).toBe("01:30");

    const lima = groupByDay(shows, NOW, "America/Lima");
    expect(lima[0].label).toBe("Tuesday");
    expect(lima[0].items[0].time).toBe("19:30");
  });

  it("gives 7 different days when the clocks change", () => {
    const days = groupByDay([], new Date("2026-10-24T22:30:00Z"), "Europe/Madrid");
    expect(new Set(days.map((d) => d.key)).size).toBe(7);
    expect(days[0].key).toBe("2026-10-25");
  });

  it("keeps today's episodes once aired, when the next is already a week away", () => {
    const aired = { airsAt: "2026-12-29T22:00:00Z", episode: 8 };
    const later = { airsAt: "2026-12-22T23:45:00Z", episode: 3 };
    const days = groupByDay([later, aired], NOW, "UTC");
    expect(days[0].items).toEqual([
      { show: aired, time: "22:00", episode: 7, aired: true },
      { show: later, time: "23:45", episode: 3, aired: false },
    ]);
    expect(days.slice(1).flatMap((d) => d.items)).toEqual([]);
  });

  it("marks what aired earlier today, before the next sync", () => {
    const days = groupByDay([show("2026-12-22T20:00:00Z")], NOW, "UTC");
    expect(days[0].items[0]).toMatchObject({ episode: 2, aired: true });
  });

  it("does not claim that a show yet to start has aired", () => {
    const first = { airsAt: "2026-12-29T22:00:00Z", episode: 1 };
    const unknown = { airsAt: "2026-12-29T22:00:00Z", episode: null };
    expect(groupByDay([first, unknown], NOW, "UTC").flatMap((d) => d.items)).toEqual([]);
  });
});

describe("timeAgo", () => {
  it.each([
    [10_000, "just now"],
    [60_000 * 5, "5 minutes ago"],
    [3_600_000, "1 hour ago"],
    [3_600_000 * 47, "47 hours ago"],
    [3_600_000 * 70, "3 days ago"],
    [86_400_000 * 6, "6 days ago"],
    [86_400_000 * 60, "Oct 23, 2026"],
  ])("%d ms ago is %s", (ms, text) => {
    expect(timeAgo(new Date(NOW.getTime() - ms), NOW)).toBe(text);
  });
});

describe("timeUntil", () => {
  it.each([
    [30_000, "any moment now"],
    [60_000 * 91, "in 1 hour"],
    [3_600_000 * 47, "in 47 hours"],
    [3_600_000 * 70, "in 2 days"],
  ])("%d ms away is %s", (ms, text) => {
    expect(timeUntil(new Date(NOW.getTime() + ms), NOW)).toBe(text);
  });
});
