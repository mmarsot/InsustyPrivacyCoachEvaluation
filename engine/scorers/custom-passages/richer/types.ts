/**
 * The shapes the richer metrics are reported in. They are plain data: the
 * report, the dashboard API and the tests all read them as they are.
 */
import type { Interval } from "../../../stats.ts";

/** Options of `richerSummaries`; defaults are the constants of each metric's file. */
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
  /** Distinct texts holding at least one expected passage (repeated runs count once). */
  cases: number;
  /** Expected passages, and texts holding one, over all runs. */
  expected: number;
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

/** Time per text of one configuration, over fresh (uncached) calls only. */
export interface Latency {
  /** Texts timed, and texts left out because a reply came from the cache. */
  fresh: number;
  cachedExcluded: number;
  /** Median and 95th percentile of the time to review one text, in ms (null: nothing timed). */
  p50Ms: number | null;
  p95Ms: number | null;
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
  latency: Latency;
}
