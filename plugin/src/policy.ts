// The versioned policy file (policy/route-policy.json), validated. POLICY.md describes it in plain
// words; router.ts applies it. A missing or malformed rule is an error at load time, never a
// silent default (scenario C1: a renamed floor field read as 0).
import { TIER_RANK, type TierName } from "./engine.ts";

export interface ModelPrice {
  input: number;                 // USD per Mtok, uncached input
  cache_read: number;            // USD per Mtok, cached input
  cache_write_multiple: number;  // x input for tokens written to cache
  output: number;                // USD per Mtok
  cache_ttl_s: number;
  ttl_basis: string;
  min_cache_prefix_tokens: number | null;
  price_source: string;
}

export interface Floor {
  id: string;
  path_globs: string[];
  min_tier: TierName;
  why?: string;
}

export interface Policy {
  policy_version: string;
  tiers: Record<TierName, string>;
  pinned_model_when_off: string;
  effort: Record<TierName, string>;
  default_tier: TierName;
  min_engine_confidence: number;
  floors: Floor[];
  step_up: { min_signals: number; thresholds: { failed_commands: number; same_file_edits: number; calls_without_progress: number } };
  step_down: { calm_calls: number; only_if_estimate_pays: boolean; after_first_edit: boolean };
  no_switch: { min_calls_between_switches: number; horizon_calls: number; min_savings_usd: number };
  cost_ceiling_usd_per_task: number;
  latency_target_ms_per_call: number;
  failover: { error_patterns: string[]; after_consecutive_failures: number };
  context_guard: { max_fraction_of_window: number };
  subtasks: { tier: TierName; tier_when_step_up_blocked: TierName; max_spec_chars: number; timeout_s: number };
  provider_constraints: { needs_own_thought_signatures: string[] };
  models: Record<string, ModelPrice>;
}

const TIERS: TierName[] = ["cheap", "strong"];
const isTier = (t: unknown): t is TierName => typeof t === "string" && (TIERS as string[]).includes(t);
const isNum = (x: unknown) => typeof x === "number" && Number.isFinite(x);

export function validatePolicy(p: any): Policy {
  const errs: string[] = [];
  if (typeof p?.policy_version !== "string") errs.push("policy_version missing");
  for (const t of TIERS) {
    const m = p?.tiers?.[t];
    if (typeof m !== "string") errs.push(`tiers.${t} missing`);
    else if (!p?.models?.[m]) errs.push(`no price entry for ${m}`);
    if (typeof p?.effort?.[t] !== "string") errs.push(`effort.${t} missing`);
  }
  if (!p?.models?.[p?.pinned_model_when_off]) errs.push("pinned_model_when_off must name a priced model");
  if (!isTier(p?.default_tier)) errs.push("default_tier must be cheap or strong");
  if (!isNum(p?.min_engine_confidence)) errs.push("min_engine_confidence missing");
  if (!Array.isArray(p?.floors)) errs.push("floors must be a list");
  for (const [i, f] of (p?.floors ?? []).entries()) {
    if (!isTier(f?.min_tier)) errs.push(`floors[${i}].min_tier must be cheap or strong (got ${JSON.stringify(f?.min_tier)})`);
    if (!Array.isArray(f?.path_globs) || f.path_globs.length === 0) errs.push(`floors[${i}].path_globs empty`);
    if (typeof f?.id !== "string") errs.push(`floors[${i}].id missing`);
  }
  for (const k of ["failed_commands", "same_file_edits", "calls_without_progress"]) {
    if (!isNum(p?.step_up?.thresholds?.[k])) errs.push(`step_up.thresholds.${k} missing`);
  }
  if (!isNum(p?.step_up?.min_signals)) errs.push("step_up.min_signals missing");
  if (!isNum(p?.step_down?.calm_calls)) errs.push("step_down.calm_calls missing");
  if (typeof p?.step_down?.only_if_estimate_pays !== "boolean") errs.push("step_down.only_if_estimate_pays missing");
  if (typeof p?.step_down?.after_first_edit !== "boolean") errs.push("step_down.after_first_edit missing");
  for (const k of ["min_calls_between_switches", "horizon_calls", "min_savings_usd"]) {
    if (!isNum(p?.no_switch?.[k])) errs.push(`no_switch.${k} missing`);
  }
  if (!isNum(p?.cost_ceiling_usd_per_task)) errs.push("cost_ceiling_usd_per_task missing");
  if (!isNum(p?.latency_target_ms_per_call)) errs.push("latency_target_ms_per_call missing");
  if (!Array.isArray(p?.failover?.error_patterns)) errs.push("failover.error_patterns missing");
  if (!isNum(p?.failover?.after_consecutive_failures)) errs.push("failover.after_consecutive_failures missing");
  if (!isNum(p?.context_guard?.max_fraction_of_window)) errs.push("context_guard.max_fraction_of_window missing");
  if (!isTier(p?.subtasks?.tier)) errs.push("subtasks.tier must be cheap or strong");
  if (!isTier(p?.subtasks?.tier_when_step_up_blocked)) errs.push("subtasks.tier_when_step_up_blocked must be cheap or strong");
  if (!Array.isArray(p?.provider_constraints?.needs_own_thought_signatures)) errs.push("provider_constraints.needs_own_thought_signatures missing");
  for (const [k, m] of Object.entries<any>(p?.models ?? {})) {
    for (const f of ["input", "cache_read", "cache_write_multiple", "output", "cache_ttl_s"]) {
      if (!isNum(m?.[f])) errs.push(`models.${k}.${f} missing`);
    }
  }
  if (errs.length) throw new Error(`route policy invalid: ${errs.join("; ")}`);
  return p as Policy;
}

/** The highest floor whose path globs match any path named in the task or touched in the session. */
export function floorFor(policy: Policy, paths: readonly string[]): Floor | undefined {
  return policy.floors
    .filter((f) => paths.some((p) => f.path_globs.some((g) => p.includes(g))))
    .sort((a, b) => TIER_RANK[b.min_tier] - TIER_RANK[a.min_tier])[0];
}

export const maxTier = (a: TierName, b: TierName): TierName => (TIER_RANK[a] >= TIER_RANK[b] ? a : b);

export function tierOf(policy: Policy, modelKey: string): TierName | null {
  for (const t of TIERS) if (policy.tiers[t] === modelKey) return t;
  return null;
}

export function splitModelKey(key: string): { provider: string; id: string } {
  const i = key.indexOf("/");
  return { provider: key.slice(0, i), id: key.slice(i + 1) };
}

/** Reference cost of one call's provider-reported usage, split as RESULTS.md reports it. */
export function priceUsage(p: ModelPrice | undefined, u: { input?: number; cacheRead?: number; cacheWrite?: number; output?: number }) {
  if (!p) return { uncached_input: 0, cached_input: 0, cache_write: 0, output: 0, total: 0, priced: false };
  const M = 1_000_000;
  const uncached_input = ((u.input ?? 0) * p.input) / M;
  const cached_input = ((u.cacheRead ?? 0) * p.cache_read) / M;
  const cache_write = ((u.cacheWrite ?? 0) * p.input * p.cache_write_multiple) / M;
  const output = ((u.output ?? 0) * p.output) / M;
  return { uncached_input, cached_input, cache_write, output, total: uncached_input + cached_input + cache_write + output, priced: true };
}
