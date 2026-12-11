import { test } from "node:test";
import assert from "node:assert/strict";
import { near, only, row } from "./fixtures.ts";

test("leakage is the share of texts with a passage not caught", () => {
  const s = only([
    row("a", [
      ["PRODUCT", true, true],
      ["CLIENT", false, false],
    ]), // leaks CLIENT
    row("b", [["PRODUCT", true, true]]), // clean
    row("c", [["PRODUCT", false, true]]), // caught, boundaries off: leaks strictly only
    row("d", [["CLIENT", false, false]]), // leaks
    row("n", [], [["PRODUCT", 0.9]]), // negative: not a text with a passage
  ]);
  assert.equal(s.overall.texts, 4);
  near(s.overall.partialLeakage.rate, 2 / 4);
  near(s.overall.strictLeakage.rate, 3 / 4);
  const product = s.byLabel.find((l) => l.label === "PRODUCT")!;
  assert.equal(product.texts, 3);
  near(product.partialLeakage.rate, 0);
  near(product.strictLeakage.rate, 1 / 3);
  const client = s.byLabel.find((l) => l.label === "CLIENT")!;
  near(client.partialLeakage.rate, 1);
});
