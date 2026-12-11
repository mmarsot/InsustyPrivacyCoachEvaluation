/**
 * Latency per text: median and 95th percentile of the time to review one
 * text, in milliseconds (the nearest-rank percentile of `aggregate.ts`).
 *
 * Only fresh calls count. A reply served from the bench's reply cache took
 * no model time, so timing it would flatter the model; such texts are left
 * out and counted. Local models time the WASM run on the bench machine;
 * connected models time the whole round trip, network included.
 */
import { percentile } from "../aggregate.ts";
import type { Scored } from "../score.ts";
import type { Latency } from "./types.ts";

/** The latency of `rows` (one configuration's results). */
export function latency(rows: Scored[]): Latency {
  const fresh = rows.filter((r) => !r.cached);
  const times = fresh.map((r) => r.reviewMs);
  return {
    fresh: fresh.length,
    cachedExcluded: rows.length - fresh.length,
    p50Ms: percentile(times, 50),
    p95Ms: percentile(times, 95),
  };
}
