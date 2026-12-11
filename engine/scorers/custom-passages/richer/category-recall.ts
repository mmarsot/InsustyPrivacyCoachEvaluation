/**
 * Recall per category, strict and partial: the share of expected passages a
 * finding caught. Strict means the finding is the passage (same
 * boundaries); partial means a finding with the right label overlaps it.
 *
 * Only the two ratios are defined here; `bootstrap.ts` turns them into
 * rates with a confidence interval and `index.ts` joins them to the other
 * families.
 */
import type { RateOf } from "./bootstrap.ts";

/** Recall's two rates, as the counts a tally holds. */
export const recallRates = {
  strictRecall: (cell) => [cell.strictFound, cell.expected],
  partialRecall: (cell) => [cell.partialFound, cell.expected],
} satisfies Record<string, RateOf>;
