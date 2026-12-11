/**
 * Strict vs partial span matching: precision, recall and F1 of one category
 * when a finding must be exactly the expected passage (strict) and when it
 * may overlap it (partial). They are the `exact` and `overlap` variants of
 * `aggregate.ts` side by side, so the F1 shown elsewhere is unchanged; a
 * wide gap means the model finds the right place but hides too much or too
 * little.
 */
import { metrics } from "../aggregate.ts";
import type { Scored } from "../score.ts";
import type { MatchScores } from "./types.ts";

/** Strict and partial scores of `label` (every label when null) over `rows`. */
export function spanMatching(
  rows: Scored[],
  label: string | null,
): { expected: number; strict: MatchScores; partial: MatchScores } {
  const m = metrics(rows, label ?? undefined);
  const scores = (p: typeof m.exact): MatchScores => ({
    precision: p.precision,
    recall: p.recall,
    f1: p.f1,
  });
  return {
    expected: m.exact.expected,
    strict: scores(m.exact),
    partial: scores(m.overlap),
  };
}
