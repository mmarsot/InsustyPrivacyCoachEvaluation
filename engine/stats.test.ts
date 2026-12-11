import { test } from "node:test";
import assert from "node:assert/strict";
import { passAtK, passPowK } from "./stats.ts";

const near = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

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
