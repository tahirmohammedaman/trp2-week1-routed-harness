// The receipt written at the end of each task (route-receipt.json, and a one-paragraph summary
// shown to the engineer). Pure: built from the per-call rows the extension collected.
import { priceUsage, type Policy } from "./policy.ts";
import type { CallUsage } from "./records.ts";

export interface CallRow {
  model: string;
  usage: CallUsage;
  failed: boolean;
  duration_ms: number | null;
  switched: boolean;
  /** Routed by copperline/auto (false for sub-tasks and pinned calls). */
  routed: boolean;
  subtask?: boolean;
}

const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

export function buildReceipt(policy: Policy, rows: CallRow[], meta: { engine: string; routeOff: boolean; routerOverheadUsd: number; switches: number }) {
  const mix: Record<string, any> = {};
  const total = { uncached_input: 0, cached_input: 0, cache_write: 0, output: 0, total: 0 };
  let prompt = 0;
  let cached = 0;
  const lat: number[] = [];
  for (const r of rows) {
    const u = r.usage;
    const m = (mix[r.model] ??= { calls: 0, subtask_calls: 0, failed_calls: 0, input_uncached: 0, cache_read: 0, cache_write: 0, output: 0, reference_cost_usd: 0 });
    m.calls += 1;
    if (r.subtask) m.subtask_calls += 1;
    if (r.failed) m.failed_calls += 1;
    m.input_uncached += u.input ?? 0;
    m.cache_read += u.cacheRead ?? 0;
    m.cache_write += u.cacheWrite ?? 0;
    m.output += u.output ?? 0;
    const p = priceUsage(policy.models[r.model], u);
    m.reference_cost_usd = r6(m.reference_cost_usd + p.total);
    for (const k of ["uncached_input", "cached_input", "cache_write", "output", "total"] as const) total[k] += p[k];
    prompt += (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
    cached += u.cacheRead ?? 0;
    if (!r.failed && !r.subtask && r.duration_ms != null) lat.push(r.duration_ms);
  }
  const calls = rows.length;
  for (const m of Object.values<any>(mix)) m.share_of_calls = calls ? Math.round((m.calls / calls) * 1000) / 1000 : 0;

  // Estimate of the same work pinned to configuration A's model. Method: every call's prompt and
  // output token counts priced at A's prices; calls that A served keep their observed cache split;
  // other calls get A's cache hit rate observed in this run (0 if A served no call here). This is an
  // ESTIMATE: a different model would have taken a different number of calls and tokens.
  const A = policy.pinned_model_when_off;
  const aPrice = policy.models[A];
  const aRows = rows.filter((r) => r.model === A);
  const aPrompt = aRows.reduce((n, r) => n + (r.usage.input ?? 0) + (r.usage.cacheRead ?? 0) + (r.usage.cacheWrite ?? 0), 0);
  const aHit = aPrompt ? aRows.reduce((n, r) => n + (r.usage.cacheRead ?? 0), 0) / aPrompt : 0;
  let pinned = 0;
  for (const r of rows) {
    if (r.model === A) {
      pinned += priceUsage(aPrice, r.usage).total;
    } else {
      const p = (r.usage.input ?? 0) + (r.usage.cacheRead ?? 0) + (r.usage.cacheWrite ?? 0);
      pinned += priceUsage(aPrice, { input: p * (1 - aHit), cacheRead: p * aHit, output: r.usage.output ?? 0 }).total;
    }
  }

  const sorted = [...lat].sort((a, b) => a - b);
  const med = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : null;
  const cost = {
    uncached_input: r6(total.uncached_input),
    cached_input: r6(total.cached_input),
    cache_write: r6(total.cache_write),
    output: r6(total.output),
    total: r6(total.total),
  };
  const hitRate = prompt ? Math.round((cached / prompt) * 1000) / 1000 : 0;
  const mixWords = Object.entries<any>(mix).map(([k, m]) => `${k} ${m.calls} call(s)`).join(", ");
  const summary =
    `copperline-route receipt (policy ${policy.policy_version}, engine ${meta.engine}${meta.routeOff ? ", ROUTING OFF" : ""}): ` +
    `${calls} call(s): ${mixWords || "none"}; ${meta.switches} switch(es). ` +
    `Reference cost $${cost.total.toFixed(4)} (uncached input $${cost.uncached_input.toFixed(4)}, cached input $${cost.cached_input.toFixed(4)}, output $${cost.output.toFixed(4)}); ` +
    `cache hit rate ${(hitRate * 100).toFixed(1)}%. ESTIMATE if pinned to ${A}: $${pinned.toFixed(4)}. Actual spend $0 (free tiers).`;
  return {
    kind: "route_receipt",
    policy_version: policy.policy_version,
    engine: meta.engine,
    route_off: meta.routeOff,
    calls,
    switches: meta.switches,
    model_mix: mix,
    reference_cost_usd: cost,
    router_overhead_usd: r6(meta.routerOverheadUsd),
    cache_hit_rate: hitRate,
    median_latency_ms: med,
    estimate_pinned_to_A: {
      label: "ESTIMATE",
      model: A,
      usd: r6(pinned),
      method: "same token counts priced at A's prices; A-served calls keep their cache split, others get A's observed hit rate in this run",
    },
    prices_note: "reference prices from the policy file (see each model's price_source); actual spend $0 on free tiers",
    summary,
  };
}
