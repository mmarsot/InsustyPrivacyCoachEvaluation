import { test } from "node:test";
import assert from "node:assert/strict";
import type {
  CompiledCase,
  Profile,
} from "../../../datasets/insusty-custom/schema.ts";
import type { ResultRecord } from "../../jobs.ts";
import type { RunMeta } from "../../meta.ts";
import { metrics } from "./aggregate.ts";
import {
  FALSE_ALARM_RATE,
  passK,
  recallAtFalseAlarm,
  richerSummaries,
} from "./richer.ts";
import { renderReport } from "./report.ts";
import {
  scoreResult,
  type Scored,
  type ScoredExpected,
  type ScoredPrediction,
} from "./score.ts";

const near = (a: number | null, b: number) =>
  assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

/** [label, matched exactly, overlapped, score of the finding that did] */
type Exp = [string, boolean, boolean, (number | null)?];
/** [label, score, overlapped an expected passage] */
type Pred = [string, number | null | undefined, boolean?];

/** A scored case of one configuration, written by hand. */
const row = (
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

const only = (rows: Scored[]) => richerSummaries(rows)[0]!;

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

// ------------------------------------------------------------ recall at a false-alarm rate

/** Negatives n1..n4 flagged at 0.9, 0.8, 0.5, 0.3; five passages found at 0.95, 0.9, 0.7, 0.4 and one missed. */
const sweepRows = () => [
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

// ------------------------------------------------------------ pass@k

/** One run of a case: passes when its only passage is caught. */
const run = (caseId: string, passes: boolean) =>
  row(caseId, [["PRODUCT", passes, passes]]);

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

// ------------------------------------------------------------ scores read from a result

const profile: Profile = {
  id: "sales",
  name: "t",
  persona: "t",
  labels: [
    { label: "PRODUCT", description: "d", examples: [], counterExamples: [] },
    { label: "CLIENT", description: "d", examples: [], counterExamples: [] },
  ],
};
const text = "Orwell slips; Acme Corp is waiting on Orwell.";
const compiled: CompiledCase = {
  id: "sales-en-001",
  profile: "sales",
  lang: "en",
  type: "clear_positive",
  difficulty: "easy",
  style: { register: "request", errors: "none" },
  text,
  expected: [
    { label: "PRODUCT", passage: "Orwell" },
    { label: "CLIENT", passage: "Acme Corp" },
  ],
  split: "dev",
  positive: true,
  lengthBucket: "short",
  spans: [
    { label: "PRODUCT", passage: "Orwell", start: 0, end: 6 },
    { label: "PRODUCT", passage: "Orwell", start: 38, end: 44 },
    { label: "CLIENT", passage: "Acme Corp", start: 14, end: 23 },
  ],
};
const chunk = (
  prefill: string,
  output: string,
  answerProbability?: number,
): ResultRecord["chunks"][number] => ({
  output,
  ms: 1,
  prefill,
  runtime: {
    backend: "wasm",
    quantization: "q8",
    promptTokens: 1,
    generatedTokens: 2,
    finishReason: "line",
    ...(answerProbability !== undefined ? { answerProbability } : {}),
  },
});
const record = (
  findings: ResultRecord["findings"],
  chunks: ResultRecord["chunks"],
): ResultRecord => ({
  key: "k",
  extSha: "s",
  model: "org/M",
  instruction: "current",
  labelVariant: "desc",
  caseId: compiled.id,
  findings,
  chunks,
  reviewMs: 1,
  at: "",
});

test("a finding takes the answer probability of the request of its label", () => {
  const scored = scoreResult(
    compiled,
    profile,
    record(
      [
        { category: "PRODUCT", start: 0, end: 6, value: "Orwell" },
        { category: "PRODUCT", start: 38, end: 44, value: "Orwell" },
        { category: "CLIENT", start: 14, end: 23, value: "Acme Corp" },
      ],
      [
        chunk("PRODUCT:", "Orwell", 0.8),
        // Another text window of the same label, also naming it, less sure.
        chunk("PRODUCT:", "Orwell", 0.5),
        chunk("CLIENT:", "Acme Corp", 0.6),
      ],
    ),
    [],
  );
  assert.deepEqual(
    scored.predicted.map((p) => [p.label, p.score]),
    [
      ["PRODUCT", 0.8],
      ["CLIENT", 0.6],
    ],
  );
  assert.deepEqual(
    scored.expected.map((e) => [e.label, e.score]),
    [
      ["PRODUCT", 0.8],
      ["CLIENT", 0.6],
    ],
  );
});

test("a finding's own confidence wins; one without any score is unscored; a miss has none", () => {
  const scored = scoreResult(
    compiled,
    profile,
    record(
      [
        {
          category: "PRODUCT",
          start: 0,
          end: 6,
          value: "Orwell",
          confidence: 0.33,
        },
        { category: "CLIENT", start: 14, end: 23, value: "Acme Corp" },
      ],
      [chunk("PRODUCT:", "Orwell", 0.9)], // no request answered CLIENT: a pattern match
    ),
    [],
  );
  assert.deepEqual(
    scored.predicted.map((p) => [p.label, p.score]),
    [
      ["PRODUCT", 0.33],
      ["CLIENT", null],
    ],
  );
  const missed = scoreResult(compiled, profile, record([], []), []);
  assert.ok(missed.expected.every((e) => !("score" in e)));
});

test("the same label of another request does not lend its probability", () => {
  const scored = scoreResult(
    compiled,
    profile,
    record(
      [{ category: "CLIENT", start: 14, end: 23, value: "Acme Corp" }],
      [chunk("PRODUCT:", "Acme Corp", 0.9)],
    ),
    [],
  );
  assert.equal(scored.predicted[0]!.score, null);
});

test("scores flow from stored results to recall at a false-alarm rate", () => {
  const rows = [
    scoreResult(
      compiled,
      profile,
      record(
        [{ category: "PRODUCT", start: 0, end: 6, value: "Orwell" }],
        [chunk("PRODUCT:", "Orwell", 0.8)],
      ),
      [],
    ),
  ];
  const r = recallAtFalseAlarm(rows);
  assert.equal(r.scoredFindings, 1);
  assert.match(r.unavailable!, /no negative/);
});

// ------------------------------------------------------------ the run report

test("the run report adds the richer metrics next to the F1 summary", () => {
  const meta = {
    name: "t",
    tier: "full",
    split: "all",
    cases: 3,
    instructions: ["current"],
    labelVariants: ["desc"],
    models: [],
    ext: { ref: "main", sha: "0123456789", subject: "s", committedAt: "" },
    datasetHash: "0123456789abcdef",
    runtime: "r",
    machine: "m",
    finishedAt: "",
  } as unknown as RunMeta;
  const html = renderReport(meta, sweepRows());
  assert.match(html, /id="summary"/);
  assert.match(html, /F1 \(overlap\)/);
  assert.match(html, /id="richer"/);
  assert.match(html, /Recall at a fixed false-alarm rate/);
  assert.match(html, /<th class="num">Recall strict<\/th>/);
  assert.doesNotMatch(html, /Reliability over repeated runs/);
  const repeated = renderReport(meta, [
    run("a", true),
    run("a", false),
    run("b", true),
    run("b", true),
  ]);
  assert.match(repeated, /Reliability over repeated runs/);
  assert.match(repeated, /no score: /);
});
