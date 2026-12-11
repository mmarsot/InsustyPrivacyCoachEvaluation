import { test } from "node:test";
import assert from "node:assert/strict";
import { only, row } from "./fixtures.ts";
import { latency } from "./index.ts";

const timed = (id: string, reviewMs: number, cached = false) =>
  row(id, [], [], { reviewMs, ...(cached ? { cached: true as const } : {}) });

test("latency is the median and 95th percentile over fresh calls", () => {
  const rows = Array.from({ length: 20 }, (_, i) =>
    timed(`t${i}`, (i + 1) * 100),
  );
  const l = latency(rows);
  assert.deepEqual(
    [l.fresh, l.cachedExcluded, l.p50Ms, l.p95Ms],
    [20, 0, 1000, 1900],
  );
});

test("a cached reply never counts toward latency", () => {
  const l = latency([
    timed("a", 400),
    timed("b", 600),
    timed("c", 1, true),
    timed("d", 2, true),
  ]);
  assert.deepEqual(
    [l.fresh, l.cachedExcluded, l.p50Ms, l.p95Ms],
    [2, 2, 400, 600],
  );
});

test("nothing timed gives no latency, and summaries carry it", () => {
  const l = latency([timed("a", 5, true)]);
  assert.deepEqual([l.fresh, l.p50Ms, l.p95Ms], [0, null, null]);
  assert.equal(only([timed("a", 250)]).latency.p50Ms, 250);
});
