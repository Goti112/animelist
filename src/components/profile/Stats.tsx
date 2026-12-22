import { LIST_STATUSES, STATUS_LABELS } from "@/lib/list-status";
import { formatScore } from "@/server/list/score";
import type { ProfileStats } from "@/server/profiles/stats";

const number = new Intl.NumberFormat("en");

/** Horizontal bars, one hue, each with its value written: the length only helps to compare. */
function Bars({ items }: { items: { name: string; count: number }[] }) {
  const most = Math.max(1, ...items.map((item) => item.count));
  return (
    <ul className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-[0.9375rem]">
      {items.map(({ name, count }) => (
        <li key={name} className="contents">
          <span className="max-w-40 truncate">{name}</span>
          <span aria-hidden className="h-2.5">
            <span
              className="block h-full min-w-0.5 rounded-r-xs bg-ink"
              style={{ width: `${(count / most) * 100}%`, opacity: count ? 1 : 0.25 }}
            />
          </span>
          <span className="text-right tabular-nums text-muted">{number.format(count)}</span>
        </li>
      ))}
    </ul>
  );
}

/** How many shows got each score, 1 to 10 by halves. */
function ScoreChart({ scores }: { scores: ProfileStats["scores"] }) {
  const most = Math.max(1, ...scores.map((step) => step.count));
  const summary = scores
    .filter((step) => step.count)
    .map((step) => `${formatScore(step.scoreX10)}: ${step.count}`)
    .join(", ");
  return (
    <figure role="img" aria-label={`Scores given. ${summary}`}>
      <div className="flex h-36 items-end gap-0.5">
        {scores.map(({ scoreX10, count }) => (
          <div
            key={scoreX10}
            className="group relative flex h-full flex-1 flex-col justify-end hover:bg-line/50"
          >
            <span className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full rounded bg-ink px-2 py-1 text-xs whitespace-nowrap text-paper group-hover:block">
              {count} rated {formatScore(scoreX10)}
            </span>
            <span
              className="block rounded-t-xs bg-ink"
              style={{ height: count ? `max(3px, ${(count / most) * 100}%)` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5 border-t pt-1 text-xs tabular-nums text-muted">
        {scores.map(({ scoreX10 }) => (
          <span key={scoreX10} className="flex-1 text-center">
            {scoreX10 % 10 === 0 ? scoreX10 / 10 : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-4xl font-bold tabular-nums [font-stretch:78%]">{value}</dd>
    </div>
  );
}

export function Stats({ stats }: { stats: ProfileStats }) {
  const days = stats.minutes / 60 / 24;
  const shows = Object.values(stats.byStatus).reduce((sum, n) => sum + n, 0);
  return (
    <section aria-label="Stats" className="flex flex-col gap-8">
      <h2 className="section-title">Stats</h2>
      <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        <Figure value={number.format(shows)} label="Shows" />
        <Figure value={number.format(stats.episodes)} label="Episodes" />
        <Figure
          value={
            days >= 2 ? `${number.format(Math.round(days))} days` : `${Math.round(stats.minutes / 60)} h`
          }
          label="Watching time"
        />
        <Figure value={formatScore(stats.averageX10)} label="Average score" />
      </dl>
      <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3 className="font-semibold">Where things stand</h3>
          <Bars
            items={LIST_STATUSES.map((status) => ({
              name: STATUS_LABELS[status],
              count: stats.byStatus[status],
            }))}
          />
        </div>
        {stats.averageX10 !== null && (
          <div className="flex flex-col gap-3">
            <h3 className="font-semibold">Scores given</h3>
            <ScoreChart scores={stats.scores} />
          </div>
        )}
        {stats.genres.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="font-semibold">Most watched genres</h3>
            <Bars items={stats.genres} />
          </div>
        )}
        {stats.studios.length > 0 && (
          <div className="flex flex-col gap-3">
            <h3 className="font-semibold">Most watched studios</h3>
            <Bars items={stats.studios} />
          </div>
        )}
      </div>
    </section>
  );
}
