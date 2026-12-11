import { test } from "node:test";
import assert from "node:assert/strict";
import { near, only, row } from "./fixtures.ts";
import { metrics } from "../aggregate.ts";

test("strict and partial matching per category", () => {
  const s = only([
    row("a", [["PRODUCT", false, true]], [["PRODUCT", 0.9, true]]), // overlaps, boundaries off
    row("b", [["PRODUCT", true, true]], [["PRODUCT", 0.9, true]]),
    row("c", [["CLIENT", false, false]]), // missed
    row("d", [["CLIENT", true, true]], [["CLIENT", 0.9, true]]),
  ]);
  const product = s.byLabel.find((l) => l.label === "PRODUCT")!;
  assert.equal(product.expected, 2);
  assert.equal(product.strictRecall.count, 1);
  near(product.strictRecall.rate, 0.5);
  near(product.partialRecall.rate, 1);
  const client = s.byLabel.find((l) => l.label === "CLIENT")!;
  near(client.strictRecall.rate, 0.5);
  near(client.partialRecall.rate, 0.5);
  assert.deepEqual(
    s.byLabel.map((l) => l.label),
    ["CLIENT", "PRODUCT"],
  );
  near(s.overall.strictRecall.rate, 0.5);
  near(s.overall.partialRecall.rate, 0.75);
  assert.equal(s.overall.label, null);
});

test("strict and partial precision, recall and F1 are the existing exact and overlap ones", () => {
  const rows = [
    row("a", [["PRODUCT", true, true]], [["PRODUCT", 0.9, true]]),
    row("b", [["PRODUCT", false, true]], [["PRODUCT", 0.8, true]]),
    row("c", [], [["PRODUCT", 0.7]]),
  ];
  const m = metrics(rows);
  const overall = only(rows).overall;
  assert.deepEqual(overall.partial, {
    precision: m.overlap.precision,
    recall: m.overlap.recall,
    f1: m.overlap.f1,
  });
  assert.deepEqual(overall.strict, {
    precision: m.exact.precision,
    recall: m.exact.recall,
    f1: m.exact.f1,
  });
});
