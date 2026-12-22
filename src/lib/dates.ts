// Hours up to two days: "tomorrow" would be wrong for something 47 hours away.
const UNITS = [
  ["day", 86_400_000, 2],
  ["hour", 3_600_000, 1],
  ["minute", 60_000, 1],
] as const;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "always" });
const calendar = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "5 minutes ago"; past a month, the date. */
export function timeAgo(date: Date, now: Date): string {
  const elapsed = now.getTime() - date.getTime();
  if (elapsed > 30 * 86_400_000) return calendar.format(date);
  for (const [unit, ms, from] of UNITS) {
    if (elapsed >= from * ms) return relative.format(-Math.round(elapsed / ms), unit);
  }
  return "just now";
}

/** "in 5 hours", "in 3 days". Rounds down: better early than late for an episode. */
export function timeUntil(date: Date, now: Date): string {
  const left = date.getTime() - now.getTime();
  for (const [unit, ms, from] of UNITS) {
    if (left >= from * ms) return relative.format(Math.floor(left / ms), unit);
  }
  return "any moment now";
}
