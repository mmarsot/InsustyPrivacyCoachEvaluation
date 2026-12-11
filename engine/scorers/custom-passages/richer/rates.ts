/**
 * Turns the counts of a tally into rates (`count` of `of`) per category.
 *
 * The test set is hand-designed and stratified, not a random sample, so the
 * rates are what the model did on these prompts: no interval is attached.
 */
import { emptyCell, sumTallies, type Cell, type Tally } from "./tally.ts";
import type { Rate } from "./types.ts";

/** A rate as the two counts it divides: `[count, of]`. */
export type RateOf = (cell: Cell) => [count: number, of: number];

/**
 * Every named rate of every category. `tallies` holds one tally per case;
 * `labels` are the categories wanted (the every-category key included).
 */
export function computeRates<Name extends string>(
  tallies: Tally[],
  labels: string[],
  definitions: Record<Name, RateOf>,
): Map<string, Record<Name, Rate>> {
  const total = sumTallies(tallies);
  const names = Object.keys(definitions) as Name[];
  return new Map(
    labels.map((label) => {
      const cell = total.get(label) ?? emptyCell();
      const rates = Object.fromEntries(
        names.map((name) => {
          const [count, of] = definitions[name](cell);
          const rate: Rate = { count, of, rate: of ? count / of : null };
          return [name, rate];
        }),
      ) as Record<Name, Rate>;
      return [label, rates];
    }),
  );
}
