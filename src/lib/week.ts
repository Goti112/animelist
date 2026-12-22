const DAY_MS = 86_400_000;

export interface Day<T> {
  /** The date there, as YYYY-MM-DD. */
  key: string;
  label: string;
  items: { show: T; time: string; episode: number | null; aired: boolean }[];
}

/**
 * Splits shows, already in order, over the 7 days from `now`, as a clock in `timeZone` sees
 * them. One whose next episode is on this weekday of next week has aired earlier today.
 */
export function groupByDay<T extends { airsAt: string; episode: number | null }>(
  shows: T[],
  now: Date,
  timeZone: string,
): Day<T>[] {
  // Canadian English writes dates as YYYY-MM-DD.
  const key = new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" });
  const label = new Intl.DateTimeFormat("en", { timeZone: "UTC", weekday: "long" });
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });

  // Counted from the date itself: adding 24 hours can skip a day when clocks change.
  const today = Date.parse(`${key.format(now)}T12:00:00Z`);
  const days: Day<T>[] = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today + i * DAY_MS);
    return { key: date.toISOString().slice(0, 10), label: label.format(date), items: [] };
  });
  const byKey = new Map(days.map((day) => [day.key, day]));
  const inAWeek = new Date(today + 7 * DAY_MS).toISOString().slice(0, 10);
  for (const show of shows) {
    const at = new Date(show.airsAt);
    const { episode } = show;
    const date = key.format(at);
    if (date === inAWeek) {
      if (episode === null || episode < 2) continue;
      days[0].items.push({ show, time: time.format(at), episode: episode - 1, aired: true });
    } else {
      byKey.get(date)?.items.push({ show, time: time.format(at), episode, aired: at < now });
    }
  }
  days[0].items.sort((a, b) => a.time.localeCompare(b.time));
  return days;
}
