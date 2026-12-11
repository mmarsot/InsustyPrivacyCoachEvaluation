/**
 * Small HTML helpers shared by the static reports: escaping, percentages,
 * meter cells and the leading model/instruction/labels columns.
 */
import type { ConfigSummary } from "./aggregate.ts";

/**
 * Text as HTML (element content or a quoted attribute); `null` and `undefined`
 * become empty.
 */
export const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
/** A 0..1 rate as a whole percentage; `–` for a missing value. */
export const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "–" : `${(100 * v).toFixed(0)}%`;
/** A 0..1 rate as a percentage with one decimal; `–` for a missing value. */
export const pct1 = (v: number | null | undefined) =>
  v === null || v === undefined ? "–" : `${(100 * v).toFixed(1)}%`;

/** A percentage cell with a meter bar. `invert` for metrics where lower is better. */
export const meter = (v: number | null | undefined, invert = false) =>
  v === null || v === undefined
    ? `<td class="num muted">–</td>`
    : `<td class="num"><span class="meter${invert ? " inv" : ""}"><span style="width:${Math.round(100 * v)}%"></span></span>${pct(v)}</td>`;

export const configHeader = `<th>Model</th><th>Instruction</th><th>Labels</th>`;
export const configCells = (
  s: Pick<ConfigSummary, "model" | "instruction" | "labelVariant">,
) =>
  `<td>${esc(s.model.replace(/^.*\//, "").replace(/-ONNX$/, ""))}</td><td>${esc(s.instruction)}</td><td>${esc(s.labelVariant)}</td>`;
