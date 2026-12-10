// The versioned policy: floors, lane tiers, per-model prices and cache lifetimes.
// Floors apply AFTER the engine. A missing or malformed floor is an error, never
// a silent 0 (the failure in scenario C1).
import type { EngineAdvice, TaskFeatures, Tier } from "./engine.ts";

export interface Floor {
  id: string;
  task_paths: string[];
  path_globs: string[];
  min_tier: Tier;
}

export interface ModelPrice {
  input: number;          // USD per Mtok, uncached input
  cache_read: number;     // USD per Mtok, cached input
  cache_write_multiple: number; // x input for tokens written to cache
  output: number;         // USD per Mtok
  cache_ttl_s: number;
  ttl_basis: string;
  min_cache_prefix_tokens: number | null;
}

export interface Policy {
  policy_version: string;
  active_lane: string;
  floors: Floor[];
  default_tier: Tier;
  switching: { horizon_calls: number; min_savings_usd: number; floors_force_switch: boolean };
  lanes: Record<string, { status: string; tiers: Record<string, string> }>;
  models: Record<string, ModelPrice>;
  rules_engine: { tier3_keywords: string[]; tier1_keywords: string[]; default_confidence: number };
}

export function validatePolicy(p: any): Policy {
  const errs: string[] = [];
  if (typeof p?.policy_version !== "string") errs.push("policy_version missing");
  if (!Array.isArray(p?.floors)) errs.push("floors must be a list");
  for (const [i, f] of (p?.floors ?? []).entries()) {
    if (![1, 2, 3].includes(f?.min_tier)) errs.push(`floors[${i}].min_tier must be 1, 2 or 3 (got ${JSON.stringify(f?.min_tier)})`);
    if (!Array.isArray(f?.task_paths) || f.task_paths.length === 0) errs.push(`floors[${i}].task_paths empty`);
  }
  const lane = p?.lanes?.[p?.active_lane];
  if (!lane) errs.push(`active_lane ${p?.active_lane} not in lanes`);
  for (const t of ["1", "2", "3"]) {
    const m = lane?.tiers?.[t];
    if (!m) errs.push(`lane ${p?.active_lane} has no tier ${t}`);
    else if (!p?.models?.[m]) errs.push(`no price entry for ${m}`);
  }
  if (errs.length) throw new Error(`route policy invalid: ${errs.join("; ")}`);
  return p as Policy;
}

export interface PolicyResult {
  tier: Tier;
  rule: string;        // floor id that fired, or "engine" / "default_tier"
  floor: Tier | 0;     // floor that applied to this task (0 = none)
  floor_id: string | null; // the floor that matched, whether it lifted the tier or was already met
  model: string;       // provider/model id for the final tier
}

function floorFor(policy: Policy, task: TaskFeatures): Floor | undefined {
  return policy.floors
    .filter((f) => f.task_paths.includes(task.taskPath))
    .filter((f) => f.path_globs.length === 0 || task.paths.some((p) => f.path_globs.some((g) => p.includes(g))))
    .sort((a, b) => b.min_tier - a.min_tier)[0];
}

export function applyPolicy(policy: Policy, task: TaskFeatures, advice: EngineAdvice): PolicyResult {
  const floor = floorFor(policy, task);
  let tier: Tier = advice.tier;
  let rule = advice.confidence >= 0.5 ? "engine" : "default_tier";
  if (rule === "default_tier") tier = policy.default_tier;
  if (floor && tier < floor.min_tier) {
    tier = floor.min_tier;
    rule = floor.id;
  }
  const model = policy.lanes[policy.active_lane].tiers[String(tier)];
  return { tier, rule, floor: floor ? floor.min_tier : 0, floor_id: floor ? floor.id : null, model };
}
