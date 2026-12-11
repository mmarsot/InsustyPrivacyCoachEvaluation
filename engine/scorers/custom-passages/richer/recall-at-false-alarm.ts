/**
 * Recall at a fixed false-alarm rate (`FALSE_ALARM_RATE`).
 *
 * Models ship with different thresholds, so comparing them as they ship
 * mixes noise level with skill. Here a model's findings are kept above a
 * score threshold; the false-alarm rate is the share of negative texts
 * (nothing to hide) with a kept finding; the recall reported is the best one
 * whose false-alarm rate stays at or under the target, so models compare at
 * the same noise level. A finding counts when its score is above the cut.
 *
 * It needs scores (see `ScoredPrediction.score`): where no finding has one
 * the result says so instead of inventing a number. A finding with no score
 * (a pattern match) stays on at every threshold.
 */
import type { Scored } from "../score.ts";
import type { RecallAtFalseAlarm } from "./types.ts";

/**
 * The false-alarm rate recall is compared at: the share of negative texts
 * that may have a finding. 5% is a usual noise budget for a redaction
 * assistant (one clean prompt in twenty flagged); the datasets hold few
 * negatives, so the report also gives how many there are.
 */
export const FALSE_ALARM_RATE = 0.05;

/**
 * Recall at the best score threshold whose false-alarm rate is at most
 * `target` (see the top of this file). Rows are one configuration's.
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
