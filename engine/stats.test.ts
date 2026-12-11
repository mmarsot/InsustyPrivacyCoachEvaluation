import { test } from "node:test";
import assert from "node:assert/strict";
import {
  passAtK,
  passPowK,
  percentileInterval,
  resampleIndices,
  seededRandom,
} from "./stats.ts";

const near = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("the seeded generator repeats and stays in [0, 1)", () => {
  const a = seededRandom(7);
  const b = seededRandom(7);
  const drawn = Array.from({ length: 50 }, () => a());
  assert.deepEqual(
    drawn,
    Array.from({ length: 50 }, () => b()),
  );
  assert.ok(drawn.every((x) => x >= 0 && x < 1));
  assert.notDeepEqual(
    drawn.slice(0, 5),
    Array.from({ length: 5 }, seededRandom(8)),
  );
});

test("resamples draw n indices with replacement, the same for a seed", () => {
  const first = resampleIndices(6, 20, 3);
  assert.equal(first.length, 20);
  assert.ok(
    first.every((r) => r.length === 6 && r.every((i) => i >= 0 && i < 6)),
  );
  assert.deepEqual(first, resampleIndices(6, 20, 3));
  assert.ok(
    first.some((r) => new Set(r).size < 6),
    "some index repeats",
  );
});

test("percentile interval of 1..101 at 95% is 3.5..98.5, nulls ignored", () => {
  const values = Array.from({ length: 101 }, (_, i) => i + 1);
  const ci = percentileInterval([null, ...values, null], 0.95)!;
  near(ci.low, 3.5);
  near(ci.high, 98.5);
  assert.equal(percentileInterval([null, null]), null);
  assert.deepEqual(percentileInterval([0.5]), { low: 0.5, high: 0.5 });
});

test("pass@k and pass^k of 2 passes in 5 attempts", () => {
  near(passAtK(5, 2, 1), 0.4);
  near(passPowK(5, 2, 1), 0.4);
  near(passAtK(5, 2, 2), 1 - (3 / 5) * (2 / 4));
  near(passPowK(5, 2, 2), (2 / 5) * (1 / 4));
  near(passAtK(5, 2, 4), 1); // fewer than 4 failures
  near(passPowK(5, 2, 3), 0); // fewer than 3 passes
});

test("pass@k and pass^k at the extremes and out of range", () => {
  near(passAtK(4, 0, 4), 0);
  near(passPowK(4, 4, 4), 1);
  near(passAtK(3, 3, 2), 1);
  assert.throws(() => passAtK(3, 1, 4), RangeError);
  assert.throws(() => passPowK(3, 1, 0), RangeError);
});
