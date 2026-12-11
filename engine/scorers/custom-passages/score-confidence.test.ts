import { test } from "node:test";
import assert from "node:assert/strict";
import type {
  CompiledCase,
  Profile,
} from "../../../datasets/insusty-custom/schema.ts";
import type { ResultRecord } from "../../jobs.ts";
import { recallAtFalseAlarm } from "./richer/index.ts";
import { scoreResult } from "./score.ts";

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
