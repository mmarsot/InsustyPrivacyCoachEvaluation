import { test } from "node:test";
import assert from "node:assert/strict";
import { near, only, row } from "./fixtures.ts";

test("recall is the share of expected passages found, per label and overall", () => {
  const rows = [
    ...Array.from({ length: 10 }, (_, i) =>
      row(`p${i}`, [["PRODUCT", i < 7, i < 7]]),
    ),
    row("c1", [["CLIENT", true, true]]),
    row("c2", [["CLIENT", false, true]]),
  ];
  const s = only(rows);
  near(s.overall.partialRecall.rate, 9 / 12);
  near(s.overall.strictRecall.rate, 8 / 12);
  assert.deepEqual(
    [s.overall.partialRecall.count, s.overall.partialRecall.of],
    [9, 12],
  );
  const product = s.byLabel.find((l) => l.label === "PRODUCT")!;
  near(product.partialRecall.rate, 0.7);
  const client = s.byLabel.find((l) => l.label === "CLIENT")!;
  near(client.strictRecall.rate, 0.5);
  near(client.partialRecall.rate, 1);
});

test("a rate with nothing to divide is null", () => {
  const s = only([row("n", [], [])]);
  assert.equal(s.overall.partialRecall.rate, null);
});

test("repeated runs of a case count as one text to hide", () => {
  const runs = ["a", "b"].flatMap((id) => [
    row(id, [["PRODUCT", true, true]]),
    row(id, [["PRODUCT", true, true]]),
  ]);
  const s = only(runs);
  assert.equal(s.overall.cases, 2);
  assert.equal(s.overall.expected, 4);
  near(s.overall.partialRecall.rate, 1);
});
