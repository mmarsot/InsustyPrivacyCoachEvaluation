import { test } from "node:test";
import assert from "node:assert/strict";
import { near, only, row } from "./fixtures.ts";

test("recall intervals hold the point estimate, repeat, and need two cases", () => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    row(`c${i}`, [["PRODUCT", i < 7, i < 7]]),
  );
  const s = only(rows);
  const recall = s.overall.partialRecall;
  near(recall.rate, 0.7);
  assert.ok(recall.ci!.low <= 0.7 && 0.7 <= recall.ci!.high);
  assert.ok(recall.ci!.low > 0.3 && recall.ci!.high < 1);
  assert.deepEqual(only(rows).overall.partialRecall, recall);
  // All found: no spread.
  const all = only(
    Array.from({ length: 12 }, (_, i) =>
      row(`c${i}`, [["PRODUCT", true, true]]),
    ),
  );
  assert.deepEqual(all.overall.partialRecall.ci, { low: 1, high: 1 });
  // Too few passages for an interval: the rate stands alone.
  const few = only(
    Array.from({ length: 5 }, (_, i) =>
      row(`c${i}`, [["PRODUCT", true, true]]),
    ),
  );
  assert.equal(few.overall.partialRecall.ci, null);
  assert.equal(few.overall.partialRecall.rate, 1);
  // One case cannot be resampled.
  assert.equal(
    only([row("only", [["PRODUCT", true, true]])]).overall.partialRecall.ci,
    null,
  );
  // More cases, narrower interval.
  const wide = recall.ci!.high - recall.ci!.low;
  const many = only(
    Array.from({ length: 100 }, (_, i) =>
      row(`m${i}`, [["PRODUCT", i < 70, i < 70]]),
    ),
  ).overall.partialRecall.ci!;
  assert.ok(many.high - many.low < wide);
});

test("repeated runs of a case count as one text to hide", () => {
  const runs = ["a", "b"].flatMap((id) => [
    row(id, [["PRODUCT", true, true]]),
    row(id, [["PRODUCT", true, true]]),
  ]);
  const s = only(runs);
  assert.equal(s.overall.cases, 2);
  assert.equal(s.overall.expected, 4);
});

test("a case's repeated runs resample together", () => {
  const once = Array.from({ length: 12 }, (_, i) =>
    row(`c${i}`, [["PRODUCT", i < 8, i < 8]]),
  );
  const twice = once.flatMap((r) => [r, r]);
  const a = only(once).overall.partialRecall;
  const b = only(twice).overall.partialRecall;
  near(b.rate, 8 / 12);
  assert.equal(b.of, 24);
  // Each case counts as one cluster: the interval is the single-run one.
  assert.deepEqual(b.ci, a.ci);
});
