/**
 * Counts per case and category. Every rate the bootstrap resamples (recall,
 * leakage) is a ratio of two of these counts, so a case is counted once
 * here and resampling only re-adds the counts of the cases picked.
 */
import type { Scored } from "../score.ts";

/** What one case adds to a category's counts. */
export interface Cell {
  /** Expected passages, and how many a finding matched exactly / overlapped. */
  expected: number;
  strictFound: number;
  partialFound: number;
  /** Texts holding the category, and how many missed a passage (exactly / by overlap). */
  texts: number;
  strictLeaks: number;
  partialLeaks: number;
}

export const emptyCell = (): Cell => ({
  expected: 0,
  strictFound: 0,
  partialFound: 0,
  texts: 0,
  strictLeaks: 0,
  partialLeaks: 0,
});

const addCell = (into: Cell, from: Cell) => {
  into.expected += from.expected;
  into.strictFound += from.strictFound;
  into.partialFound += from.partialFound;
  into.texts += from.texts;
  into.strictLeaks += from.strictLeaks;
  into.partialLeaks += from.partialLeaks;
};

/** Key of the every-category cell in a tally. */
export const ALL = "\u0000all";
export type Tally = Map<string, Cell>;

/**
 * One case's counts per category and over all of them. A case's repeated
 * runs add up in the same tally, so they resample together.
 */
export function tallyCase(runs: Scored[]): Tally {
  const tally: Tally = new Map();
  for (const run of runs) {
    const labels = new Set(run.expected.map((e) => e.label));
    for (const label of [ALL, ...labels]) {
      const items = run.expected.filter(
        (e) => label === ALL || e.label === label,
      );
      if (!items.length) continue;
      const cell = tally.get(label) ?? emptyCell();
      cell.expected += items.length;
      cell.strictFound += items.filter((e) => e.exact).length;
      cell.partialFound += items.filter((e) => e.overlap).length;
      cell.texts++;
      cell.strictLeaks += items.some((e) => !e.exact) ? 1 : 0;
      cell.partialLeaks += items.some((e) => !e.overlap) ? 1 : 0;
      tally.set(label, cell);
    }
  }
  return tally;
}

/** Every category's counts over the cases at `picked` (all of them when absent). */
export function sumTallies(tallies: Tally[], picked?: Int32Array): Tally {
  const total: Tally = new Map();
  const add = (tally: Tally) => {
    for (const [label, cell] of tally) {
      const into = total.get(label) ?? emptyCell();
      addCell(into, cell);
      total.set(label, into);
    }
  };
  if (picked) for (const i of picked) add(tallies[i]!);
  else tallies.forEach(add);
  return total;
}
