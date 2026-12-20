export class InvalidScoreError extends Error {
  override name = "InvalidScoreError";
}

/**
 * Turns user input into a score stored x10 (8.5 -> 85). Accepts 1-10 in steps of 0.5, as a
 * number or a decimal string; null and "" clear the score.
 */
export function parseScore(input: unknown): number | null {
  if (input === null || input === "") return null;
  const isDecimalString = typeof input === "string" && /^\d+(\.\d+)?$/.test(input);
  const score = typeof input === "number" || isDecimalString ? Number(input) : NaN;
  if (!(score >= 1 && score <= 10 && Number.isInteger(score * 2))) {
    throw new InvalidScoreError("Scores go from 1 to 10 in steps of 0.5");
  }
  return score * 10;
}

export function formatScore(x10: number | null): string {
  return x10 === null ? "–" : String(x10 / 10);
}
