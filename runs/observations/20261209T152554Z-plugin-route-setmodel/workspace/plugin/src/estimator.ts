// Stay vs switch. Price the next `horizon` calls two ways and pick the cheaper,
// unless a floor forces the switch:
//   stay:   keep the current model; the prefix is a cache hit if the last call was
//           within the provider's cache lifetime, otherwise a cold re-read.
//   switch: move to the target model; its cache is cold, so the whole prefix is
//           paid at the input price (x write multiple) on the first call, then
//           read from cache on later calls in the horizon.
// Inputs come from the provider-reported usage of the last call (cached and
// uncached input tokens), never from an estimate of the prompt.
import type { ModelPrice } from "./policy.ts";

export interface CallShape {
  prefixTokens: number;  // stable prefix (last call's cached + uncached input)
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
  since_last_s: number | null;
  ttl_s: number;
  horizon: number;
  cheaper: "stay" | "switch";
}

export function estimate(
  current: ModelPrice,
  target: ModelPrice,
  shape: CallShape,
  sinceLastS: number | null,
  horizon: number,
): Estimate {
  const cacheable = (p: ModelPrice) => p.min_cache_prefix_tokens == null || shape.prefixTokens >= p.min_cache_prefix_tokens;
  const stayWarm = sinceLastS != null && sinceLastS <= current.cache_ttl_s && cacheable(current);
  let stay = callCost(current, shape, stayWarm, !stayWarm);
  let sw = callCost(target, shape, false, true);
  for (let i = 1; i < horizon; i++) {
    stay += callCost(current, shape, cacheable(current), false);
    sw += callCost(target, shape, cacheable(target), false);
  }
  return {
    stay_usd: round6(stay),
    switch_usd: round6(sw),
    stay_warm: stayWarm,
    since_last_s: sinceLastS,
    ttl_s: current.cache_ttl_s,
    horizon,
    cheaper: sw < stay ? "switch" : "stay",
  };
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
