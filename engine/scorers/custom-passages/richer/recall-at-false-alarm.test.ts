import { test } from "node:test";
import assert from "node:assert/strict";
import { near, row, sweepRows } from "./fixtures.ts";
import { FALSE_ALARM_RATE, recallAtFalseAlarm } from "./index.ts";

test("the default false-alarm rate is a named parameter", () => {
  assert.equal(FALSE_ALARM_RATE, 0.05);
  assert.equal(recallAtFalseAlarm(sweepRows()).target, FALSE_ALARM_RATE);
});

test("recall at a false-alarm rate sweeps the score threshold", () => {
  const rows = sweepRows();
  // One negative in four may alarm: findings above 0.8.
  const quarter = recallAtFalseAlarm(rows, 0.25);
  assert.equal(quarter.unavailable, null);
  assert.equal(quarter.threshold, 0.8);
  near(quarter.falseAlarmRate, 0.25);
  near(quarter.recall, 2 / 5); // the findings at 0.95 and 0.9
  assert.equal(quarter.negatives, 4);
  assert.equal(quarter.expected, 5);
  assert.equal(quarter.scoredFindings, 8);
  near(quarter.keepAll!.falseAlarmRate, 1);
  near(quarter.keepAll!.recall, 4 / 5);
  // Half the negatives may alarm: findings above 0.5 (0.9 and 0.8 on negatives).
  const half = recallAtFalseAlarm(rows, 0.5);
  assert.equal(half.threshold, 0.5);
  near(half.recall, 3 / 5); // 0.95, 0.9 and 0.7
  // Everything may alarm: nothing is dropped.
  const all = recallAtFalseAlarm(rows, 1);
  assert.equal(all.threshold, null);
  near(all.recall, 4 / 5);
  // No alarm allowed: the cut reaches the highest finding on a negative.
  const none = recallAtFalseAlarm(rows, 0);
  assert.equal(none.threshold, 0.9);
  near(none.recall, 1 / 5);
  // A looser target never lowers recall.
  assert.ok(half.recall! >= quarter.recall! && quarter.recall! >= none.recall!);
});

test("a finding without a score stays on at every threshold", () => {
  const rows = [
    row("n1", [], [["PRODUCT", 0.9]]),
    row("n2", [], []),
    row("p", [["PRODUCT", true, true, null]], [["PRODUCT", null, true]]), // pattern match
    row("q", [["PRODUCT", true, true, 0.6]], [["PRODUCT", 0.6, true]]),
  ];
  const r = recallAtFalseAlarm(rows, 0);
  assert.equal(r.scoredFindings, 2);
  assert.equal(r.unscoredFindings, 1);
  assert.equal(r.threshold, 0.9); // up to the negative's 0.9
  near(r.recall, 1 / 2); // only the pattern match survives
  // An unscored finding on a negative cannot be silenced.
  const stuck = recallAtFalseAlarm(
    [
      row("n1", [], [["PRODUCT", null]]),
      row("p", [["PRODUCT", true, true, 0.6]], [["PRODUCT", 0.6, true]]),
    ],
    0,
  );
  assert.match(stuck.unavailable!, /pattern/);
  assert.equal(stuck.recall, null);
});

test("recall at a false-alarm rate says why it is unavailable", () => {
  const noScore = recallAtFalseAlarm([
    row("n", [], [["PRODUCT", null]]),
    row("p", [["PRODUCT", true, true, null]], [["PRODUCT", null, true]]),
  ]);
  assert.match(noScore.unavailable!, /no finding carries a score/);
  assert.equal(noScore.recall, null);
  assert.equal(noScore.threshold, null);
  assert.match(
    recallAtFalseAlarm([row("p", [["PRODUCT", false, false]])]).unavailable!,
    /no finding at all/,
  );
  assert.match(
    recallAtFalseAlarm([
      row("p", [["PRODUCT", true, true, 0.5]], [["PRODUCT", 0.5, true]]),
    ]).unavailable!,
    /no negative/,
  );
  // Results stored before scores existed carry none.
  assert.match(
    recallAtFalseAlarm([
      row("n", [], [["PRODUCT", undefined]]),
      row("p", [["PRODUCT", true, true]], [["PRODUCT", undefined, true]]),
    ]).unavailable!,
    /no finding carries a score/,
  );
});
