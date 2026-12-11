/**
 * pass@k and pass^k over repeated runs of the same case.
 *
 * A run passes a case when every expected passage is caught (a negative:
 * nothing flagged) and it did not error. pass@k is the chance that at least
 * one of k runs passes (the unbiased estimator of Chen et al., 2021); pass^k
 * that all k do (reliability). They need several results for the same case
 * in one configuration (`npm run bench -- --repeats k`). Where every run of
 * every case found the same things the model is deterministic and pass@k
 * would only repeat pass@1, so the result is flagged `identical`.
 */
import { passAtK, passPowK } from "../../../stats.ts";
import type { Scored } from "../score.ts";
import type { PassK } from "./types.ts";

/** Largest k reported for pass@k and pass^k. */
export const MAX_PASS_K = 10;

/** Whether one run passes its case: everything caught (a negative: nothing flagged), no error. */
export const runPasses = (r: Scored): boolean =>
  !r.error &&
  !r.timeout &&
  r.expected.every((e) => e.overlap) &&
  !r.falsePositiveCase;

/**
 * pass@k and pass^k over cases with repeated runs, for k from 1 to the fewest
 * runs any case has (at most `MAX_PASS_K`); null when a configuration has no
 * repeated run (each case once), so there is nothing to vary.
 */
export function passK(rows: Scored[]): PassK | null {
  const byCase = new Map<string, boolean[]>();
  const signatures = new Map<string, Set<string>>();
  for (const r of rows) {
    byCase.set(r.caseId, [...(byCase.get(r.caseId) ?? []), runPasses(r)]);
    const signature = JSON.stringify([
      r.predicted.map((p) => [p.label, p.value.toLowerCase()]).sort(),
      r.expected.map((e) => [e.overlap, e.exact]),
    ]);
    signatures.set(
      r.caseId,
      (signatures.get(r.caseId) ?? new Set()).add(signature),
    );
  }
  const attempts = [...byCase.values()];
  const runs = Math.min(MAX_PASS_K, ...attempts.map((a) => a.length));
  if (!attempts.length || runs < 2) return null;
  const passes = attempts.map((a) => a.filter(Boolean).length);
  const mean = (f: (n: number, c: number) => number) =>
    attempts.reduce((sum, a, i) => sum + f(a.length, passes[i]!), 0) /
    attempts.length;
  return {
    cases: attempts.length,
    runs,
    identical: [...signatures.values()].every((s) => s.size === 1),
    mixedCases: attempts.filter(
      (a, i) => passes[i]! > 0 && passes[i]! < a.length,
    ).length,
    ks: Array.from({ length: runs }, (_, i) => {
      const k = i + 1;
      return {
        k,
        passAt: mean((n, c) => passAtK(n, c, k)),
        passPow: mean((n, c) => passPowK(n, c, k)),
      };
    }),
  };
}
