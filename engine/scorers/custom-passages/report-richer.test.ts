import { test } from "node:test";
import assert from "node:assert/strict";
import type { RunMeta } from "../../meta.ts";
import { renderReport } from "./report.ts";
import { run, sweepRows } from "./richer/fixtures.ts";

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
  assert.match(html, /<th class="num">Recall \(95% CI\)<\/th>/);
  assert.match(html, /Recall at a fixed false-alarm rate/);
  assert.match(html, /<th class="num">Recall strict \(95% CI\)<\/th>/);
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
