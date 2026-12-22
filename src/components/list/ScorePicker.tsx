import { CommitSelect } from "@/components/ui/CommitSelect";
import { formatScore } from "@/server/list/score";

const SCORES_X10 = Array.from({ length: 19 }, (_, i) => 100 - i * 5);

export function ScorePicker({
  scoreX10,
  onChange,
  label = "Score",
}: {
  scoreX10: number | null;
  onChange: (score: string) => void;
  label?: string;
}) {
  return (
    <CommitSelect
      aria-label={label}
      value={scoreX10 === null ? "" : formatScore(scoreX10)}
      onCommit={onChange}
      className={`field field-sm tabular-nums ${scoreX10 === null ? "text-muted" : "font-semibold"}`}
    >
      <option value="">No score</option>
      {SCORES_X10.map((x10) => (
        <option key={x10} value={formatScore(x10)}>
          {formatScore(x10)}
        </option>
      ))}
    </CommitSelect>
  );
}
