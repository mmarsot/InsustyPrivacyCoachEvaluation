/**
 * Hand-made scored cases shared by the richer metrics tests: a `row` is one
 * scored run of a case, written as the passages it should find and what it
 * found, so each test states its situation in a few lines.
 */
import type { Scored, ScoredExpected, ScoredPrediction } from "../score.ts";
import { richerSummaries } from "./index.ts";
import assert from "node:assert/strict";

/** Asserts a rate is `b`, to rounding. */
export const near = (a: number | null, b: number) =>
  assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

/** [label, matched exactly, overlapped, score of the finding that did] */
export type Exp = [string, boolean, boolean, (number | null)?];
/** [label, score, overlapped an expected passage] */
export type Pred = [string, number | null | undefined, boolean?];

/** A scored case of one configuration, written by hand. */
export const row = (
  caseId: string,
  expected: Exp[],
  predicted: Pred[] = [],
  extra: Partial<Scored> = {},
): Scored =>
  ({
    caseId,
    model: "M",
    instruction: "current",
    labelVariant: "desc",
    config: "M | current | desc",
    positive: expected.length > 0,
    expected: expected.map(
      ([label, exact, overlap, score], i): ScoredExpected => ({
        label,
        passage: `p${i}`,
        exact,
        overlap,
        anyLabel: overlap,
        ...(score !== undefined ? { score } : {}),
      }),
    ),
    predicted: predicted.map(
      ([label, score, hit = false], i): ScoredPrediction => ({
        label,
        value: `v${i}`,
        exact: false,
        overlap: hit,
        ...(score !== undefined ? { score } : {}),
      }),
    ),
    detected: expected.some((e) => e[2]),
    falsePositiveCase: !expected.length && predicted.length > 0,
    timeout: false,
    ...extra,
  }) as Scored;

export const only = (rows: Scored[]) => richerSummaries(rows)[0]!;

/** Negatives n1..n4 flagged at 0.9, 0.8, 0.5, 0.3; five passages found at 0.95, 0.9, 0.7, 0.4 and one missed. */
export const sweepRows = () => [
  row("n1", [], [["PRODUCT", 0.9]]),
  row("n2", [], [["PRODUCT", 0.8]]),
  row("n3", [], [["PRODUCT", 0.5]]),
  row("n4", [], [["PRODUCT", 0.3]]),
  row(
    "p1",
    [
      ["PRODUCT", true, true, 0.95],
      ["PRODUCT", true, true, 0.9],
    ],
    [
      ["PRODUCT", 0.95, true],
      ["PRODUCT", 0.9, true],
    ],
  ),
  row(
    "p2",
    [
      ["PRODUCT", true, true, 0.7],
      ["PRODUCT", true, true, 0.4],
      ["PRODUCT", false, false],
    ],
    [
      ["PRODUCT", 0.7, true],
      ["PRODUCT", 0.4, true],
    ],
  ),
];

/** One run of a case: passes when its only passage is caught. */
export const run = (caseId: string, passes: boolean) =>
  row(caseId, [["PRODUCT", passes, passes]]);
