/**
 * Richer metrics of the Private AI review, next to the passage-level F1 of
 * `aggregate.ts` (which they never replace or change), all computed from the
 * scored results of one configuration:
 *
 * 1. **Strict vs partial matching, per category.** Strict: the finding's text
 *    is the expected passage (same boundaries); partial: a finding with the
 *    right label overlaps it. Precision, recall and F1 under both.
 * 2. **Recall per category with a bootstrap confidence interval** (given
 *    from `MIN_INTERVAL_COUNT` passages or texts up). Cases are
 *    resampled with replacement (a case's passages and attempts move
 *    together), `BOOTSTRAP_RESAMPLES` times, seeded; the interval is the
 *    central `CONFIDENCE_LEVEL` of the resampled recalls.
 * 3. **Leakage rate.** Of the texts holding at least one expected passage,
 *    the share where at least one was not caught (strict and partial, with
 *    the same interval). Per category: texts holding that category.
 * 4. **Recall at a fixed false-alarm rate** (`FALSE_ALARM_RATE`). A model's
 *    findings are kept above a score threshold; the false-alarm rate is the
 *    share of negative texts with a kept finding. The recall reported is the
 *    best one whose false-alarm rate stays at or under the target, so models
 *    compare at the same noise level instead of at whatever threshold each
 *    one ships with (a finding counts when its score is above the cut). It
 *    needs scores: see `ScoredPrediction.score`.
 *    Unavailable (and said so) where no finding has a score. A finding with
 *    no score (a pattern match) stays on at every threshold.
 * 5. **pass@k and pass^k.** Needs several results for the same case in one
 *    configuration (repeated runs of a model that can answer differently); a
 *    run passes a case when every expected passage is caught (a negative:
 *    nothing flagged) and it did not error. pass@k: at least one of k runs
 *    passes; pass^k: all k pass (reliability). Reported only where a
 *    configuration has repeated runs of every one of its cases, and not as a
 *    reliability measure when all its runs of every case are identical
 *    (deterministic: pass@k would only repeat pass@1).
 */
import {
  BOOTSTRAP_RESAMPLES,
  BOOTSTRAP_SEED,
  CONFIDENCE_LEVEL,
  passAtK,
  passPowK,
  percentileInterval,
  resampleIndices,
  type Interval,
} from "../../stats.ts";
import { metrics } from "./aggregate.ts";
import type { Scored } from "./score.ts";

/**
 * The false-alarm rate recall is compared at: the share of negative texts
 * that may have a finding. 5% is a usual noise budget for a redaction
 * assistant (one clean prompt in twenty flagged); the datasets hold few
 * negatives, so the report also gives how many there are.
 */
export const FALSE_ALARM_RATE = 0.05;
/**
 * Fewest passages (recall) or texts (leakage) a rate needs for an interval:
 * resampling a handful of cases gives spreads like [0%–0%] that look certain
 * and are not, so below this the rate is shown without one.
 */
export const MIN_INTERVAL_COUNT = 10;
/** Largest k reported for pass@k and pass^k. */
export const MAX_PASS_K = 10;

/** Options of `richerSummaries`; defaults are the exported constants. */
export interface RicherOptions {
  falseAlarmRate?: number;
  resamples?: number;
  level?: number;
  seed?: number;
}

/** `count` of `of`, as a rate (null when `of` is 0) with its bootstrap interval (null when it cannot be told). */
export interface Rate {
  count: number;
  of: number;
  rate: number | null;
  ci: Interval | null;
}

/** Precision, recall and F1 under one matching rule. */
export interface MatchScores {
  precision: number | null;
  recall: number | null;
  f1: number | null;
}

/** One category (or every category, `label` null) of one configuration. */
export interface CategoryRicher {
  label: string | null;
  /** Expected passages. */
  expected: number;
  /** Texts holding at least one expected passage. */
  texts: number;
  strict: MatchScores;
  partial: MatchScores;
  /** Strict recall: expected passages a finding reproduced exactly. */
  strictRecall: Rate;
  /** Partial recall: expected passages a finding with the right label overlapped. */
  partialRecall: Rate;
  /** Texts where an expected passage was not matched exactly. */
  strictLeakage: Rate;
  /** Texts where an expected passage was not overlapped. */
  partialLeakage: Rate;
}

/** Recall at the target false-alarm rate, or why it cannot be told. */
export interface RecallAtFalseAlarm {
  /** The target false-alarm rate. */
  target: number;
  /** Negative texts the rate is measured on. */
  negatives: number;
  expected: number;
  /** Findings with a score / without one (kept at every threshold). */
  scoredFindings: number;
  unscoredFindings: number;
  /** Null: no score to sweep, with the reason. */
  unavailable: string | null;
  /**
   * Findings must score above it to count; null when none is dropped, or
   * with `unavailable`. The highest score drops every scored finding.
   */
  threshold: number | null;
  /** Share of expected passages still overlapped at the threshold. */
  recall: number | null;
  /** The false-alarm rate at the threshold (at or under the target). */
  falseAlarmRate: number | null;
  /** Recall and false-alarm rate with every finding kept, for reference. */
  keepAll: { recall: number | null; falseAlarmRate: number | null } | null;
}

/** pass@k and pass^k per k, over cases with that many repeated runs. */
export interface PassK {
  /** Cases, and the fewest runs any of them has (the largest k reported). */
  cases: number;
  runs: number;
  /** Cases whose runs did not all pass or all fail. */
  mixedCases: number;
  /**
   * Every case's runs found exactly the same things: the model is
   * deterministic here, so pass@k and pass^k only repeat pass@1 and are not
   * reported as a reliability measure.
   */
  identical: boolean;
  ks: Array<{ k: number; passAt: number; passPow: number }>;
}

/** One configuration's richer metrics. */
export interface RicherSummary {
  config: string;
  model: string;
  instruction: string;
  labelVariant: string;
  overall: CategoryRicher;
  byLabel: CategoryRicher[];
  recallAtFalseAlarm: RecallAtFalseAlarm;
  /** Null when no case has repeated runs. */
  passK: PassK | null;
}

// ------------------------------------------------------------ tallies

/** What one case adds to a category's counts. */
interface Cell {
  expected: number;
  strictFound: number;
  partialFound: number;
  texts: number;
  strictLeaks: number;
  partialLeaks: number;
}
const emptyCell = (): Cell => ({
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
const ALL = "\u0000all";
type Tally = Map<string, Cell>;

/** One case's counts per category and over all of them; all its runs add up. */
function tallyCase(runs: Scored[]): Tally {
  const tally: Tally = new Map();
  for (const r of runs) {
    const labels = new Set(r.expected.map((e) => e.label));
    for (const label of [ALL, ...labels]) {
      const items = r.expected.filter(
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

const ratio = (count: number, of: number) => (of ? count / of : null);

type RateOf = (cell: Cell) => [count: number, of: number];
const RATES = {
  strictRecall: (c) => [c.strictFound, c.expected],
  partialRecall: (c) => [c.partialFound, c.expected],
  strictLeakage: (c) => [c.strictLeaks, c.texts],
  partialLeakage: (c) => [c.partialLeaks, c.texts],
} satisfies Record<string, RateOf>;
type RateName = keyof typeof RATES;

/** Every category's counts over the cases at `picked` (all of them when absent). */
function sumTallies(tallies: Tally[], picked?: Int32Array): Tally {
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

/** Rates of every category with intervals from the case bootstrap. */
function bootstrapRates(
  tallies: Tally[],
  labels: string[],
  options: Required<RicherOptions>,
): Map<string, Record<RateName, Rate>> {
  const point = sumTallies(tallies);
  const names = Object.keys(RATES) as RateName[];
  // Resampled rates per category and rate; a resample without the category's
  // cases gives no rate for it.
  const draws = new Map<string, Record<RateName, Array<number | null>>>();
  for (const label of labels)
    draws.set(
      label,
      Object.fromEntries(
        names.map((n) => [n, [] as Array<number | null>]),
      ) as Record<RateName, Array<number | null>>,
    );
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
          const [count, of] = RATES[name](cell);
          draws.get(label)![name].push(ratio(count, of));
        }
      }
    }
  return new Map(
    labels.map((label) => {
      const cell = point.get(label) ?? emptyCell();
      return [
        label,
        Object.fromEntries(
          names.map((name) => {
            const [count, of] = RATES[name](cell);
            return [
              name,
              {
                count,
                of,
                rate: ratio(count, of),
                ci:
                  of >= MIN_INTERVAL_COUNT
                    ? percentileInterval(draws.get(label)![name], options.level)
                    : null,
              },
            ];
          }),
        ) as Record<RateName, Rate>,
      ];
    }),
  );
}

// ------------------------------------------------------------ recall at a false-alarm rate

/**
 * Recall at the best score threshold whose false-alarm rate is at most
 * `target` (see the file header). Rows are one configuration's.
 */
export function recallAtFalseAlarm(
  rows: Scored[],
  target = FALSE_ALARM_RATE,
): RecallAtFalseAlarm {
  const negatives = rows.filter((r) => !r.positive);
  const expected = rows.flatMap((r) => r.expected);
  const predictions = rows.flatMap((r) => r.predicted);
  const scored = predictions.filter((p) => typeof p.score === "number").length;
  const base = {
    target,
    negatives: negatives.length,
    expected: expected.length,
    scoredFindings: scored,
    unscoredFindings: predictions.length - scored,
  };
  const unavailable = (reason: string): RecallAtFalseAlarm => ({
    ...base,
    unavailable: reason,
    threshold: null,
    recall: null,
    falseAlarmRate: null,
    keepAll: null,
  });
  if (!scored)
    return unavailable(
      predictions.length
        ? "no finding carries a score: this model reports none (connected models, or results stored before scores were kept: rerun the bench to rescore from the cache)"
        : "no finding at all, so no score to sweep",
    );
  if (!negatives.length)
    return unavailable("no negative text, so no false-alarm rate");
  if (!expected.length) return unavailable("no expected passage, so no recall");

  // A finding is kept above a cut when it has no score or scores more than it.
  const kept = (score: number | null | undefined, cut: number) =>
    score === null || score === undefined || score > cut;
  const at = (cut: number) => {
    const alarmed = negatives.filter((r) =>
      r.predicted.some((p) => kept(p.score, cut)),
    ).length;
    const found = expected.filter(
      (e) => e.overlap && kept(e.score, cut),
    ).length;
    return {
      falseAlarmRate: alarmed / negatives.length,
      recall: found / expected.length,
    };
  };
  // Cuts from the most permissive (keep all) up through every distinct score
  // (the last one drops every scored finding).
  const cuts = [
    ...new Set(
      predictions
        .map((p) => p.score)
        .filter((s): s is number => typeof s === "number"),
    ),
  ].sort((a, b) => a - b);
  const keepAll = at(Number.NEGATIVE_INFINITY);
  for (const cut of [Number.NEGATIVE_INFINITY, ...cuts]) {
    const point = at(cut);
    if (point.falseAlarmRate <= target)
      return {
        ...base,
        unavailable: null,
        threshold: Number.isFinite(cut) ? cut : null,
        recall: point.recall,
        falseAlarmRate: point.falseAlarmRate,
        keepAll,
      };
  }
  // Even with every scored finding dropped, unscored ones (pattern matches)
  // alarm more negative texts than the target allows.
  return {
    ...base,
    unavailable:
      "unscored findings (pattern matches) alone exceed the target false-alarm rate",
    threshold: null,
    recall: null,
    falseAlarmRate: null,
    keepAll,
  };
}

// ------------------------------------------------------------ pass@k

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

// ------------------------------------------------------------ summaries

/** One category of `rows` (every category when `label` is null). */
function category(
  rows: Scored[],
  label: string | null,
  rates: Record<RateName, Rate>,
): CategoryRicher {
  const m = metrics(rows, label ?? undefined);
  const scores = (p: typeof m.exact): MatchScores => ({
    precision: p.precision,
    recall: p.recall,
    f1: p.f1,
  });
  return {
    label,
    expected: m.exact.expected,
    texts: rates.partialLeakage.of,
    strict: scores(m.exact),
    partial: scores(m.overlap),
    ...rates,
  };
}

/**
 * The richer metrics of every configuration in `rows`, in the order rows
 * first mention them.
 */
export function richerSummaries(
  rows: Scored[],
  options: RicherOptions = {},
): RicherSummary[] {
  const opts: Required<RicherOptions> = {
    falseAlarmRate: FALSE_ALARM_RATE,
    resamples: BOOTSTRAP_RESAMPLES,
    level: CONFIDENCE_LEVEL,
    seed: BOOTSTRAP_SEED,
    ...options,
  };
  return [...new Set(rows.map((r) => r.config))].map((config) => {
    const mine = rows.filter((r) => r.config === config);
    const first = mine[0]!;
    const labels = [
      ...new Set(mine.flatMap((r) => r.expected.map((e) => e.label))),
    ].sort();
    const byCase = new Map<string, Scored[]>();
    for (const r of mine)
      byCase.set(r.caseId, [...(byCase.get(r.caseId) ?? []), r]);
    const rates = bootstrapRates(
      [...byCase.values()].map(tallyCase),
      [ALL, ...labels],
      opts,
    );
    return {
      config,
      model: first.model,
      instruction: first.instruction,
      labelVariant: first.labelVariant,
      overall: category(mine, null, rates.get(ALL)!),
      byLabel: labels.map((l) => category(mine, l, rates.get(l)!)),
      recallAtFalseAlarm: recallAtFalseAlarm(mine, opts.falseAlarmRate),
      passK: passK(mine),
    };
  });
}
