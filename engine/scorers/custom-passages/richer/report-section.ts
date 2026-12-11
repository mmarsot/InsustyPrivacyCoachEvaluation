/**
 * The "Richer metrics" section of a run's static report: a headline table
 * first (recall with its interval, F1, leakage, recall at the fixed
 * false-alarm rate, pass@k), then the per-label detail and the two
 * metrics that need extra data. Called by `../report.ts`.
 */
import {
  configCells,
  configHeader,
  esc,
  meter,
  pct,
  pct1,
} from "../report-format.ts";
import type { CategoryRicher, Rate, RicherSummary } from "./types.ts";

const oneDecimal = (v: number) => (100 * v).toFixed(1);

/** A rate with its 95% interval, e.g. `42.7% (29.2–57.4)`; the interval is left out where it cannot be told. */
export const rateWithInterval = (r: Rate) =>
  r.rate === null
    ? "–"
    : `${pct1(r.rate)}${r.ci ? ` (${oneDecimal(r.ci.low)}–${oneDecimal(r.ci.high)})` : ""}`;

const rateCell = (r: Rate) =>
  `<td class="num" title="${r.count} of ${r.of}">${rateWithInterval(r)}</td>`;

/** pass@k at the largest k, or why there is none. */
function passSummary(s: RicherSummary): string {
  if (!s.passK) return "–";
  if (s.passK.identical) return "deterministic: not applicable";
  const last = s.passK.ks[s.passK.ks.length - 1]!;
  return `k=${last.k}: ${pct1(last.passAt)} / ${pct1(last.passPow)}`;
}

/** Median / 95th percentile time per text over fresh calls, in ms. */
const latencyText = (s: RicherSummary) =>
  s.latency.p50Ms === null ? "–" : `${s.latency.p50Ms} / ${s.latency.p95Ms}`;

function headline(summaries: RicherSummary[]): string {
  const rows = summaries
    .map((s) => {
      const far = s.recallAtFalseAlarm;
      return `<tr>${configCells(s)}<td class="num">${s.overall.cases}</td>${rateCell(s.overall.partialRecall)}${meter(s.overall.partial.f1)}${rateCell(s.overall.partialLeakage)}<td class="num">${far.unavailable ? "no score" : pct1(far.recall)}</td><td class="num">${esc(passSummary(s))}</td><td class="num">${latencyText(s)}</td></tr>`;
    })
    .join("");
  return `<div class="scroll"><table><thead><tr>${configHeader}<th class="num">Texts to hide</th><th class="num">Recall (95% CI)</th><th class="num">F1</th><th class="num">Leakage (95% CI)</th><th class="num">Recall at fixed FA rate</th><th class="num">pass@k / pass^k</th><th class="num">Latency p50 / p95 (ms)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

const detailRow = (s: RicherSummary, c: CategoryRicher) =>
  `<tr>${configCells(s)}<td>${c.label === null ? "<i>all</i>" : `<code>${esc(c.label)}</code>`}</td><td class="num">${c.expected}</td><td class="num">${c.texts}</td>${meter(c.strict.f1)}${meter(c.partial.f1)}${rateCell(c.strictRecall)}${rateCell(c.partialRecall)}${rateCell(c.strictLeakage)}${rateCell(c.partialLeakage)}</tr>`;

/** The whole section for the configurations of a run. */
export function richerSection(summaries: RicherSummary[]): string {
  const rows = summaries
    .flatMap((s) => [s.overall, ...s.byLabel].map((c) => detailRow(s, c)))
    .join("");
  const far = summaries
    .map((s) => {
      const r = s.recallAtFalseAlarm;
      return `<tr>${configCells(s)}<td class="num">${pct(r.target)}</td><td class="num">${r.negatives}</td>${
        r.unavailable
          ? `<td colspan="5" class="muted" style="white-space: normal; min-width: 28em">no score: ${esc(r.unavailable)}</td>`
          : `${meter(r.recall)}<td class="num">${pct(r.falseAlarmRate)}</td><td class="num">${r.threshold === null ? "keep all" : `&gt; ${r.threshold.toFixed(2)}`}</td>${meter(r.keepAll?.recall)}<td class="num">${pct(r.keepAll?.falseAlarmRate)}</td>`
      }</tr>`;
    })
    .join("");
  const repeated = summaries.filter((s) => s.passK && !s.passK.identical);
  const deterministic = summaries
    .filter((s) => s.passK?.identical)
    .map(
      (s) =>
        `<li>${esc(`${s.model.replace(/^.*\//, "").replace(/-ONNX$/, "")} · ${s.instruction} · ${s.labelVariant}`)}: ${s.passK!.runs} runs of ${s.passK!.cases} cases found exactly the same things each time: deterministic, so pass@k and pass^k do not apply (they would only repeat pass@1).</li>`,
    )
    .join("");
  const passes = repeated
    .flatMap((s) =>
      s.passK!.ks.map(
        (x) =>
          `<tr>${configCells(s)}<td class="num">${s.passK!.cases}</td><td class="num">${s.passK!.mixedCases}</td><td class="num">${x.k}</td>${meter(x.passAt)}${meter(x.passPow)}</tr>`,
      ),
    )
    .join("");
  return `<h2 id="richer">Richer metrics</h2>
<p>Next to F1, never instead of it. The test set is one sample of prompts, so every rate carries a <b>95% CI</b>: a bootstrap over the cases (resampled with replacement, seeded) saying how far the rate could move on another sample of the same size. A rate over fewer than 10 items shows none. <b>Recall</b>: expected passages found (a finding with the right label overlaps it; <b>strict</b>: same boundaries). <b>Leakage</b>: texts holding something to hide where at least one passage was missed.</p>
${headline(summaries)}
<h3>Per label</h3>
<div class="scroll"><table><thead><tr>${configHeader}<th>Label</th><th class="num">Expected</th><th class="num">Texts</th><th class="num">F1 strict</th><th class="num">F1 partial</th><th class="num">Recall strict (95% CI)</th><th class="num">Recall partial (95% CI)</th><th class="num">Leakage strict (95% CI)</th><th class="num">Leakage partial (95% CI)</th></tr></thead><tbody>${rows}</tbody></table></div>
<h3>Recall at a fixed false-alarm rate</h3>
<p>Findings are kept above a score threshold; the false-alarm rate is the share of negative texts with a kept finding. Recall is read at the lowest threshold whose false-alarm rate stays at or under the target, so models compare at the same noise level. The score is the answer probability of the request that produced the finding (or the finding's own confidence); a model that reports none has no value here, and none is invented.</p>
<div class="scroll"><table><thead><tr>${configHeader}<th class="num">Target FA rate</th><th class="num">Negatives</th><th class="num">Recall</th><th class="num">FA rate reached</th><th class="num">Threshold</th><th class="num">Recall (no threshold)</th><th class="num">FA rate (no threshold)</th></tr></thead><tbody>${far}</tbody></table></div>
${
  passes
    ? `<h3>Reliability over repeated runs</h3>
<p>A run passes a case when every expected passage is caught (a negative: nothing flagged). <b>pass@k</b>: at least one of k runs passes; <b>pass^k</b>: all k pass. Shown only for configurations with repeated runs of their cases.</p>
<div class="scroll"><table><thead><tr>${configHeader}<th class="num">Cases</th><th class="num">Cases that varied</th><th class="num">k</th><th class="num">pass@k</th><th class="num">pass^k</th></tr></thead><tbody>${passes}</tbody></table></div>`
    : ""
}${deterministic ? `<h3>Repeated runs, identical</h3><ul>${deterministic}</ul>` : ""}`;
}
