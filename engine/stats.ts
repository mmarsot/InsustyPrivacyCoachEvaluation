/**
 * Small statistics shared by the scorers' richer metrics: a seeded random
 * generator, bootstrap confidence intervals over resampled cases, and the
 * pass@k / pass^k estimators. Pure functions, no I/O.
 */

/** Bootstrap resamples behind every confidence interval. */
export const BOOTSTRAP_RESAMPLES = 1000;
/** Coverage of every confidence interval (a 95% percentile interval). */
export const CONFIDENCE_LEVEL = 0.95;
/** Seed of the bootstrap, fixed so the same results always give the same intervals. */
export const BOOTSTRAP_SEED = 20260611;

/** A confidence interval, both ends inclusive. */
export interface Interval {
  low: number;
  high: number;
}

/** A seeded generator of numbers in `[0, 1)` (mulberry32). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `resamples` index lists of length `n`, each drawn with replacement, from a
 * generator seeded with `seed`: the case resamples of a cluster bootstrap.
 */
export function resampleIndices(
  n: number,
  resamples: number,
  seed: number,
): Int32Array[] {
  const random = seededRandom(seed);
  return Array.from({ length: resamples }, () => {
    const picked = new Int32Array(n);
    for (let i = 0; i < n; i++) picked[i] = Math.floor(random() * n);
    return picked;
  });
}

/** The `q` quantile (0..1) of an ascending list, interpolated between neighbours. */
function quantile(sorted: number[], q: number): number {
  const at = q * (sorted.length - 1);
  const lower = Math.floor(at);
  const upper = Math.ceil(at);
  return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * (at - lower);
}

/**
 * The percentile interval holding `level` of the bootstrapped statistics
 * (ignoring null ones, resamples where the statistic was undefined), or null
 * when there are none.
 */
export function percentileInterval(
  values: ReadonlyArray<number | null>,
  level = CONFIDENCE_LEVEL,
): Interval | null {
  const defined = values
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  if (!defined.length) return null;
  const tail = (1 - level) / 2;
  return { low: quantile(defined, tail), high: quantile(defined, 1 - tail) };
}

/**
 * The unbiased pass@k estimator: the chance that at least one of `k` attempts
 * passes, given `c` passes in `n` attempts (`n >= k`). 1 when fewer than `k`
 * attempts failed.
 */
export function passAtK(n: number, c: number, k: number): number {
  if (k < 1 || k > n)
    throw new RangeError(`pass@k needs 1 <= k <= n (k=${k}, n=${n})`);
  if (n - c < k) return 1;
  let allFail = 1;
  for (let i = 0; i < k; i++) allFail *= (n - c - i) / (n - i);
  return 1 - allFail;
}

/**
 * The pass^k estimator: the chance that all `k` attempts pass, given `c`
 * passes in `n` attempts (`n >= k`). 0 when fewer than `k` attempts passed.
 */
export function passPowK(n: number, c: number, k: number): number {
  if (k < 1 || k > n)
    throw new RangeError(`pass^k needs 1 <= k <= n (k=${k}, n=${n})`);
  if (c < k) return 0;
  let allPass = 1;
  for (let i = 0; i < k; i++) allPass *= (c - i) / (n - i);
  return allPass;
}
