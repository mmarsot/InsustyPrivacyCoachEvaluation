/**
 * Turns count ratios into rates with a bootstrap confidence interval.
 *
 * The test set is one sample of prompts, so a rate (recall 42.7%) is only
 * as sure as the number of prompts behind it. The interval says how far the
 * rate could move on another sample of the same size: the cases are
 * resampled with replacement `BOOTSTRAP_RESAMPLES` times (seeded, so the
 * same results always give the same interval) and the interval is the
 * central `CONFIDENCE_LEVEL` of the resampled rates.
 */
import { percentileInterval, resampleIndices } from "../../../stats.ts";
import { emptyCell, sumTallies, type Cell, type Tally } from "./tally.ts";
import type { Rate } from "./types.ts";

/**
 * Fewest passages (recall) or texts (leakage) a rate needs for an interval:
 * resampling a handful of cases gives spreads like [0%–0%] that look certain
 * and are not, so below this the rate is shown without one.
 */
export const MIN_INTERVAL_COUNT = 10;

/** A rate as the two counts it divides: `[count, of]`. */
export type RateOf = (cell: Cell) => [count: number, of: number];

/** Resampling settings of the bootstrap. */
export interface BootstrapOptions {
  resamples: number;
  level: number;
  seed: number;
}

const ratio = (count: number, of: number) => (of ? count / of : null);

/**
 * Every named rate of every category, with intervals from the case
 * bootstrap. `tallies` holds one tally per case; `labels` are the
 * categories wanted (the every-category key included).
 */
export function bootstrapRates<Name extends string>(
  tallies: Tally[],
  labels: string[],
  definitions: Record<Name, RateOf>,
  options: BootstrapOptions,
): Map<string, Record<Name, Rate>> {
  const names = Object.keys(definitions) as Name[];
  const point = sumTallies(tallies);
  // Resampled rates per category and rate; a resample without the category's
  // cases gives no rate for it.
  const draws = new Map<string, Record<Name, Array<number | null>>>();
  for (const label of labels)
    draws.set(
      label,
      Object.fromEntries(names.map((n) => [n, []])) as unknown as Record<
        Name,
        Array<number | null>
      >,
    );
  // One case cannot be resampled into anything but itself.
  if (tallies.length >= 2)
    for (const picked of resampleIndices(
      tallies.length,
      options.resamples,
      options.seed,
    )) {
      const sample = sumTallies(tallies, picked);
      for (const label of labels) {
        const cell = sample.get(label) ?? emptyCell();
        for (const name of names) {
          const [count, of] = definitions[name](cell);
          draws.get(label)![name].push(ratio(count, of));
        }
      }
    }
  return new Map(
    labels.map((label) => {
      const cell = point.get(label) ?? emptyCell();
      const rates = Object.fromEntries(
        names.map((name) => {
          const [count, of] = definitions[name](cell);
          const rate: Rate = {
            count,
            of,
            rate: ratio(count, of),
            ci:
              of >= MIN_INTERVAL_COUNT
                ? percentileInterval(draws.get(label)![name], options.level)
                : null,
          };
          return [name, rate];
        }),
      ) as Record<Name, Rate>;
      return [label, rates];
    }),
  );
}
