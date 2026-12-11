import { test } from "node:test";
import assert from "node:assert/strict";
import { near, only, row, run } from "./fixtures.ts";
import type { Scored } from "../score.ts";
import { passK } from "./index.ts";

test("pass@k and pass^k over repeated runs", () => {
  const rows = [
    ...[true, true, true].map((p) => run("a", p)),
    ...[true, false, false].map((p) => run("b", p)),
    ...[false, false, false].map((p) => run("c", p)),
  ];
  const p = passK(rows)!;
  assert.equal(p.cases, 3);
  assert.equal(p.runs, 3);
  assert.equal(p.mixedCases, 1);
  assert.deepEqual(
    p.ks.map((x) => x.k),
    [1, 2, 3],
  );
  near(p.ks[0]!.passAt, (1 + 1 / 3 + 0) / 3);
  near(p.ks[0]!.passPow, (1 + 1 / 3 + 0) / 3);
  near(p.ks[1]!.passAt, (1 + 2 / 3 + 0) / 3);
  near(p.ks[1]!.passPow, (1 + 0 + 0) / 3);
  near(p.ks[2]!.passAt, 2 / 3);
  near(p.ks[2]!.passPow, 1 / 3);
  // pass^k never exceeds pass@k.
  assert.ok(p.ks.every((x) => x.passPow <= x.passAt));
});

test("pass@k is reported only where cases have repeated runs", () => {
  assert.equal(passK([run("a", true), run("b", false)]), null);
  assert.equal(only([run("a", true), run("b", false)]).passK, null);
  // The fewest runs of any case bounds k.
  const uneven = [
    run("a", true),
    run("a", true),
    run("a", false),
    run("b", true),
    run("b", false),
  ];
  assert.equal(passK(uneven)!.runs, 2);
  // A case that was run once keeps the configuration out.
  assert.equal(passK([run("a", true), run("a", true), run("b", true)]), null);
});

test("runs that found exactly the same things are flagged as deterministic", () => {
  const same = passK([
    row("a", [["PRODUCT", true, true]], [["PRODUCT", 0.9, true]]),
    row("a", [["PRODUCT", true, true]], [["PRODUCT", 0.8, true]]),
    row("b", [["PRODUCT", false, false]]),
    row("b", [["PRODUCT", false, false]]),
  ])!;
  assert.equal(same.identical, true);
  assert.equal(same.mixedCases, 0);
  const varies = passK([run("a", true), run("a", false)])!;
  assert.equal(varies.identical, false);
  // Same outcome, different findings: not identical.
  assert.equal(
    passK([
      row("a", [["PRODUCT", true, true]], [["PRODUCT", 0.9, true]]),
      row(
        "a",
        [["PRODUCT", true, true]],
        [
          ["PRODUCT", 0.9, true],
          ["PRODUCT", 0.5],
        ],
      ),
    ])!.identical,
    false,
  );
});

test("a negative passes a run with no finding; an error or a miss fails it", () => {
  const runs = [
    row("n", [], []),
    row("n", [], [["PRODUCT", 0.9]]), // false alarm
    row("p", [["PRODUCT", true, true]], [], {
      error: "boom",
    } as Partial<Scored>),
    row("p", [["PRODUCT", true, true]]),
  ];
  const p = passK(runs)!;
  assert.equal(p.cases, 2);
  near(p.ks[0]!.passAt, 0.5);
  near(p.ks[1]!.passAt, 1);
  near(p.ks[1]!.passPow, 0);
});
