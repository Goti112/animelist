import { formatScore } from "@/server/list/score";

const SCORES_X10 = Array.from({ length: 19 }, (_, i) => 100 - i * 5);

export function ScorePicker({
  scoreX10,
  onChange,
}: {
  scoreX10: number | null;
  onChange: (score: string) => void;
}) {
  return (
    <select
      aria-label="Score"
      value={scoreX10 === null ? "" : formatScore(scoreX10)}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-md border bg-background px-2 py-1 text-sm"
    >
      <option value="">No score</option>
      {SCORES_X10.map((x10) => (
        <option key={x10} value={formatScore(x10)}>
          {formatScore(x10)}
        </option>
      ))}
    </select>
  );
}
