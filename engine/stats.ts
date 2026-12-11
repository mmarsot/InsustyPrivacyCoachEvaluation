/**
 * The pass@k / pass^k estimators of the scorers' richer metrics. Pure
 * functions, no I/O.
 */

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
