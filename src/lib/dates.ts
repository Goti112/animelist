const UNITS = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
] as const;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const calendar = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "5 minutes ago", "yesterday"; past a month, the date. */
export function timeAgo(date: Date, now: Date): string {
  const elapsed = now.getTime() - date.getTime();
  if (elapsed > 30 * 86_400_000) return calendar.format(date);
  for (const [unit, ms] of UNITS) {
    if (elapsed >= ms) return relative.format(-Math.floor(elapsed / ms), unit);
  }
  return "just now";
}

/** "in 5 hours", "tomorrow". */
export function timeUntil(date: Date, now: Date): string {
  const left = date.getTime() - now.getTime();
  for (const [unit, ms] of UNITS) {
    if (left >= ms) return relative.format(Math.floor(left / ms), unit);
  }
  return "any moment now";
}
