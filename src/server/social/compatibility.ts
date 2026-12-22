const MIN_SHOWS = 5;
/** Between a 1 and a 10. */
const WIDEST_GAP_X10 = 90;

/**
 * How alike two people's tastes are, 0–100, from the scores (x10) they gave the same shows;
 * null with fewer than 5. It is the correlation of the scores, so someone strict and someone
 * generous who prefer the same shows still match. When either always gives the same score
 * there is no correlation, and it measures how close the scores are instead.
 */
export function compatibility(pairs: (readonly [number, number])[]): number | null {
  const n = pairs.length;
  if (n < MIN_SHOWS) return null;
  const meanA = pairs.reduce((sum, [a]) => sum + a, 0) / n;
  const meanB = pairs.reduce((sum, [, b]) => sum + b, 0) / n;
  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  let gap = 0;
  for (const [a, b] of pairs) {
    covariance += (a - meanA) * (b - meanB);
    varianceA += (a - meanA) ** 2;
    varianceB += (b - meanB) ** 2;
    gap += Math.abs(a - b);
  }
  const allSame = (pick: 0 | 1) => pairs.every((pair) => pair[pick] === pairs[0][pick]);
  if (allSame(0) || allSame(1)) return Math.round((1 - gap / n / WIDEST_GAP_X10) * 100);
  const r = covariance / Math.sqrt(varianceA * varianceB);
  return Math.round(((Math.min(1, Math.max(-1, r)) + 1) / 2) * 100);
}
