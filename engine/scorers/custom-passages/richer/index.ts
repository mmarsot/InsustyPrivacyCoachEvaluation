/**
 * Richer metrics of the Private AI review, next to the passage-level F1 of
 * `aggregate.ts` (which they never replace or change), all computed from the
 * scored results of one configuration. One file per metric family; this one
 * joins them into `RicherSummary`. See the folder README.
 */
import {
  BOOTSTRAP_RESAMPLES,
  BOOTSTRAP_SEED,
  CONFIDENCE_LEVEL,
} from "../../../stats.ts";
import type { Scored } from "../score.ts";
import { bootstrapRates } from "./bootstrap.ts";
import { recallRates } from "./category-recall.ts";
import { latency } from "./latency.ts";
import { leakageRates } from "./leakage.ts";
import { passK } from "./pass-k.ts";
import {
  FALSE_ALARM_RATE,
  recallAtFalseAlarm,
} from "./recall-at-false-alarm.ts";
import { spanMatching } from "./span-matching.ts";
import { ALL, tallyCase } from "./tally.ts";
import type { CategoryRicher, RicherOptions, RicherSummary } from "./types.ts";

export { MIN_INTERVAL_COUNT } from "./bootstrap.ts";
export { latency } from "./latency.ts";
export { MAX_PASS_K, passK, runPasses } from "./pass-k.ts";
export { FALSE_ALARM_RATE, recallAtFalseAlarm };
export type {
  CategoryRicher,
  Latency,
  MatchScores,
  PassK,
  Rate,
  RecallAtFalseAlarm,
  RicherOptions,
  RicherSummary,
} from "./types.ts";

type CategoryRates = Pick<
  CategoryRicher,
  "strictRecall" | "partialRecall" | "strictLeakage" | "partialLeakage"
>;

/** One category of `rows` (every category when `label` is null). */
function category(
  rows: Scored[],
  label: string | null,
  rates: CategoryRates,
): CategoryRicher {
  const holding = rows.filter((r) =>
    r.expected.some((e) => label === null || e.label === label),
  );
  return {
    label,
    cases: new Set(holding.map((r) => r.caseId)).size,
    ...spanMatching(rows, label),
    texts: rates.partialLeakage.of,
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
    // Recall and leakage share one bootstrap: the same resampled cases.
    const rates: Map<string, CategoryRates> = bootstrapRates(
      [...byCase.values()].map(tallyCase),
      [ALL, ...labels],
      { ...recallRates, ...leakageRates },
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
      latency: latency(mine),
    };
  });
}
