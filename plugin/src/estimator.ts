// Stay vs switch. Price the next `horizon` calls two ways and pick the cheaper,
// unless a floor forces the switch:
//   stay:   keep the current model. The prefix is a cache hit only if the last call was
//           within the provider's cache lifetime, the prefix is long enough to cache, and
//           the provider has not shown us that it is not caching (evidence "never").
//   switch: move to the target model. Its cache is cold, so the whole prefix is paid at
//           the input price (x write multiple) on the first call, then read from cache on
//           later calls in the horizon if that model caches.
// Inputs come from the provider-reported usage of the last successful call (cached and
// uncached input tokens), never from an estimate of the prompt.
import type { ModelPrice } from "./policy.ts";
import type { CacheEvidence } from "./records.ts";

export interface CallShape {
  prefixTokens: number;  // stable prefix (last successful call's cached + uncached input)
  newTokens: number;     // fresh input per call beyond the prefix
  outputTokens: number;  // expected output per call
}

const M = 1_000_000;

export function callCost(p: ModelPrice, shape: CallShape, warm: boolean, writes: boolean): number {
  const prefix = warm
    ? shape.prefixTokens * p.cache_read
    : shape.prefixTokens * p.input * (writes ? p.cache_write_multiple : 1);
  return (prefix + shape.newTokens * p.input + shape.outputTokens * p.output) / M;
}

export interface Estimate {
  stay_usd: number;
  switch_usd: number;
  stay_warm: boolean;
  stay_evidence: CacheEvidence;
  target_evidence: CacheEvidence;
  since_last_s: number | null;
  ttl_s: number;
  horizon: number;
  cold_reason: string | null;
  cheaper: "stay" | "switch";
}

export function estimate(
  current: ModelPrice,
  target: ModelPrice,
  shape: CallShape,
  sinceLastS: number | null,
  horizon: number,
  stayEvidence: CacheEvidence = "unconfirmed",
  targetEvidence: CacheEvidence = "unconfirmed",
  coldReason: string | null = null, // e.g. "compaction": the current model's cache is gone whatever the gap
): Estimate {
  const cacheable = (p: ModelPrice) => p.min_cache_prefix_tokens == null || shape.prefixTokens >= p.min_cache_prefix_tokens;
  const curCaches = cacheable(current) && stayEvidence !== "never";
  const tgtCaches = cacheable(target) && targetEvidence !== "never";
  const stayWarm = coldReason == null && sinceLastS != null && sinceLastS <= current.cache_ttl_s && curCaches;
  let stay = callCost(current, shape, stayWarm, !stayWarm && curCaches);
  let sw = callCost(target, shape, false, tgtCaches);
  for (let i = 1; i < horizon; i++) {
    stay += callCost(current, shape, curCaches, false);
    sw += callCost(target, shape, tgtCaches, false);
  }
  return {
    stay_usd: round6(stay),
    switch_usd: round6(sw),
    stay_warm: stayWarm,
    stay_evidence: stayEvidence,
    target_evidence: targetEvidence,
    since_last_s: sinceLastS,
    ttl_s: current.cache_ttl_s,
    horizon,
    cold_reason: coldReason ?? (stayWarm ? null : sinceLastS == null ? "no_previous_call" : sinceLastS > current.cache_ttl_s ? "idle_gap" : "not_cacheable"),
    cheaper: sw < stay ? "switch" : "stay",
  };
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
