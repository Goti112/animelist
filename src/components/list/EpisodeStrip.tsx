const MAX_TICKS = 28;

/** The show as a strip of film: one frame per episode, highlighted once seen. */
export function EpisodeStrip({ progress, episodes }: { progress: number; episodes: number | null }) {
  if (episodes === null || episodes > MAX_TICKS) {
    // Without a known end, the strip stays open instead of guessing a share.
    const share = episodes === null ? (progress > 0 ? 0.5 : 0) : progress / episodes;
    return (
      <div
        aria-hidden
        className={`h-2.5 w-full overflow-hidden rounded-xs bg-line ${episodes === null ? "[mask-image:linear-gradient(to_right,black_40%,transparent)]" : ""}`}
      >
        <div
          className="h-full origin-left bg-mark transition-transform duration-300 motion-reduce:transition-none"
          style={{ transform: `scaleX(${share})` }}
        />
      </div>
    );
  }
  return (
    <div aria-hidden className="flex h-2.5 w-full gap-0.5">
      {Array.from({ length: episodes }, (_, i) => (
        <span
          key={i}
          className={`max-w-6 flex-1 rounded-xs transition-colors duration-300 motion-reduce:transition-none ${i < progress ? "bg-mark" : "bg-line"}`}
        />
      ))}
    </div>
  );
}
