/**
 * Leakage rate: of the texts holding at least one expected passage (of the
 * category, per category), the share where at least one passage was not
 * caught. This is what a user feels: one missed client name leaks the
 * prompt, however many other items were found, so leakage is never lower
 * than the miss rate of the passages.
 *
 * Only the two ratios are defined here; `bootstrap.ts` turns them into
 * rates with a confidence interval.
 */
import type { RateOf } from "./bootstrap.ts";

/** Leakage's two rates (strict: not matched exactly; partial: not overlapped), as tally counts. */
export const leakageRates = {
  strictLeakage: (cell) => [cell.strictLeaks, cell.texts],
  partialLeakage: (cell) => [cell.partialLeaks, cell.texts],
} satisfies Record<string, RateOf>;
