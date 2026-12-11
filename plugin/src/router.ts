// The policy applied to one LLM call. Pure: everything it needs comes in as arguments, so the
// extension, the unit tests and scripts/replay.py's re-evaluation use the same code.
//
// Order (each step can only see the result of the steps before it; POLICY.md lists the same order):
//   1 kill switch      ROUTE=off or /route off: pin configuration A's model, nothing else runs
//   2 engine           first call of a task: the engine's tier if its confidence is high enough,
//                      else the policy's default tier
//   3 step up          cheap -> strong when >= step_up.min_signals session signals are active
//                      (or the engine asks for strong and no_switch spacing allows it)
//   4 step down        strong -> cheap after step_down.calm_calls calls with no signal (waived
//                      when the strong model is slower than the latency target), only if the
//                      engine does not insist on strong, spacing allows it, and the estimate pays
//   5 cost ceiling     reference cost so far >= ceiling: cheap
//   6 context guard    prompt too big for the cheap model's window: strong
//   7 failover         the last retry Pi will make (3rd consecutive rate limit / overload on the
//                      chosen model): the other tier
//   8 floors           nothing above can leave a task below its floor
//   9 thought signatures  a switch TO a provider that needs its own thought signatures (Gemini) is
//                      refused when another model made tool calls in this turn: Gemini answers
//                      HTTP 400 (observed 2026-12-11). The task stays where it is; a refused
//                      step-up sends sub-tasks to the strong tier instead. This is the only step
//                      that can leave a task below a floor, and it is recorded as floor_blocked.
import type { EngineAdvice, TierName } from "./engine.ts";
import type { SessionFeatures } from "./features.ts";
import type { Estimate } from "./estimator.ts";
import { floorFor, maxTier, type Policy } from "./policy.ts";
import { TIER_RANK } from "./engine.ts";

export interface RouterState {
  /** Tier the last routed call went to (null before the first call). */
  tier: TierName | null;
  /** callIndex at the last switch. */
  lastSwitchCall: number | null;
  /** Consecutive routed calls with no step-up signal active. */
  calmCalls: number;
  switches: number;
  /** Reference cost of this task's calls so far (provider-reported usage x policy prices). */
  costSoFarUsd: number;
  /** A step-up (or floor) was due but refused by the thought-signature rule: sub-tasks go strong. */
  stepUpBlocked: boolean;
}

export const initialState = (): RouterState => ({ tier: null, lastSwitchCall: null, calmCalls: 0, switches: 0, costSoFarUsd: 0, stepUpBlocked: false });

export interface DecideInput {
  policy: Policy;
  features: SessionFeatures;
  advice: EngineAdvice;
  state: RouterState;
  reason: "user" | "continuation" | "retry" | "direct";
  /** For reason "retry": the failed attempt's model key and error message. */
  failed?: { model: string; error: string; consecutive: number } | null;
  off: boolean;
  /** Median latency (ms) of the strong model's last 3 successful calls, or null. */
  strongLatencyMedianMs: number | null;
  /** Context window of the cheap model (0 = unknown, guard off). */
  cheapContextWindow: number;
  /** Physical model of the latest successful response (null on the first call). */
  currentModel: string | null;
  /** Prices staying on currentModel against switching to `to`. Null when either has no price. */
  estimateFor: (to: string) => Estimate | null;
}

export interface Decision {
  tier: TierName;
  model: string;
  effort: string;
  /** The rule that set the final tier. */
  rule: string;
  /** Every rule that was checked and what it said, in order, for the trace. */
  steps: string[];
  floor_id: string | null;
  floor_tier: TierName | null;
  /** "first" (no previous model), "stay" or "switch" relative to currentModel. */
  action: "first" | "stay" | "switch";
  /** Stay/switch estimate for the candidate switch, if one was considered. */
  estimate: Estimate | null;
  /** The candidate model the estimate was computed for (may differ from `model` when rejected). */
  estimate_target: string | null;
  /** The thought-signature rule refused a switch to a stronger tier. */
  step_up_blocked: boolean;
  /** That refusal left the task below its floor. */
  floor_blocked: boolean;
}

export function decide(i: DecideInput): Decision {
  const { policy: p, features: f, advice, state } = i;
  const steps: string[] = [];
  const floor = floorFor(p, f.paths);

  if (i.off) {
    const model = p.pinned_model_when_off;
    const tier = (Object.keys(p.tiers) as TierName[]).find((t) => p.tiers[t] === model) ?? "strong";
    return {
      tier, model, effort: p.effort[tier], rule: "kill_switch", steps: ["kill_switch: routing off, pinned to configuration A's model"],
      floor_id: floor?.id ?? null, floor_tier: floor?.min_tier ?? null,
      action: i.currentModel == null ? "first" : i.currentModel === model ? "stay" : "switch", estimate: null, estimate_target: null,
      step_up_blocked: false, floor_blocked: false,
    };
  }

  const confOk = advice.confidence >= p.min_engine_confidence;
  const engineTier: TierName = confOk ? advice.tier : p.default_tier;
  const signals = f.activeSignals;
  let tier: TierName;
  let rule: string;
  let estimate: Estimate | null = null;
  let estimateTarget: string | null = null;

  if (state.tier == null) {
    tier = engineTier;
    rule = confOk ? "engine" : "default_tier";
    steps.push(`${rule}: ${advice.engine} says ${advice.tier} (confidence ${advice.confidence}${confOk ? "" : `, below ${p.min_engine_confidence}`}) -> ${tier}`);
  } else {
    tier = state.tier;
    rule = "stay";
    const sinceSwitch = state.lastSwitchCall == null ? Infinity : f.callIndex - state.lastSwitchCall;
    const spaced = sinceSwitch >= p.no_switch.min_calls_between_switches;
    if (tier === "cheap") {
      if (signals.length >= p.step_up.min_signals) {
        tier = "strong";
        rule = "step_up";
        steps.push(`step_up: ${signals.length} signals active (${signals.join(", ")}) >= ${p.step_up.min_signals}`);
      } else if (confOk && advice.tier === "strong") {
        if (spaced) {
          tier = "strong";
          rule = "engine_up";
          steps.push(`engine_up: ${advice.engine} asks for strong (confidence ${advice.confidence})`);
        } else {
          rule = "no_switch:spacing";
          steps.push(`no_switch: engine asks for strong but only ${sinceSwitch} calls since the last switch (< ${p.no_switch.min_calls_between_switches})`);
        }
      } else {
        steps.push(`stay cheap: ${signals.length} signal(s)${signals.length ? ` (${signals.join(", ")})` : ""}, engine says ${advice.tier}`);
      }
    } else {
      const slow = i.strongLatencyMedianMs != null && i.strongLatencyMedianMs > p.latency_target_ms_per_call;
      const calm = state.calmCalls >= p.step_down.calm_calls;
      const engineInsists = confOk && advice.tier === "strong";
      if (p.step_down.after_first_edit && f.successfulEdits === 0) {
        steps.push("stay strong: no successful edit yet (the strong model plans and makes the first change)");
      } else if (signals.length > 0) {
        steps.push(`stay strong: signal(s) active (${signals.join(", ")})`);
      } else if (engineInsists) {
        steps.push(`stay strong: ${advice.engine} asks for strong (confidence ${advice.confidence})`);
      } else if (!calm && !slow) {
        steps.push(`stay strong: ${state.calmCalls} calm call(s) < ${p.step_down.calm_calls}`);
      } else if (!spaced) {
        rule = "no_switch:spacing";
        steps.push(`no_switch: step-down due but only ${sinceSwitch} calls since the last switch`);
      } else {
        const why = slow && !calm ? `latency: strong median ${i.strongLatencyMedianMs} ms > target ${p.latency_target_ms_per_call} ms` : `${state.calmCalls} calm calls`;
        const target = p.tiers.cheap;
        estimate = i.currentModel && i.currentModel !== target ? i.estimateFor(target) : null;
        estimateTarget = estimate ? target : null;
        const saving = estimate ? estimate.stay_usd - estimate.switch_usd : 0;
        if (p.step_down.only_if_estimate_pays && estimate && !(estimate.cheaper === "switch" && saving >= p.no_switch.min_savings_usd)) {
          rule = "no_switch:estimate";
          steps.push(`no_switch: step-down due (${why}) but switching saves $${saving.toFixed(6)} over ${estimate.horizon} calls (< $${p.no_switch.min_savings_usd})`);
        } else {
          tier = "cheap";
          rule = slow && !calm ? "step_down:latency" : "step_down";
          steps.push(`${rule}: ${why}; ${estimate ? `switch saves $${saving.toFixed(6)} over ${estimate.horizon} calls` : "no estimate needed (no warm prefix on another model)"}`);
        }
      }
    }
  }

  if (state.costSoFarUsd >= p.cost_ceiling_usd_per_task && tier === "strong") {
    tier = "cheap";
    rule = "cost_ceiling";
    steps.push(`cost_ceiling: $${state.costSoFarUsd.toFixed(4)} spent >= $${p.cost_ceiling_usd_per_task} ceiling -> cheap`);
  }

  if (tier === "cheap" && i.cheapContextWindow > 0 && f.contextTokens > p.context_guard.max_fraction_of_window * i.cheapContextWindow) {
    tier = "strong";
    rule = "context_guard";
    steps.push(`context_guard: prompt ${f.contextTokens} tokens > ${p.context_guard.max_fraction_of_window} x cheap window ${i.cheapContextWindow}`);
  }

  if (i.reason === "retry" && i.failed && i.failed.model === p.tiers[tier] && isTransient(p, i.failed.error) && i.failed.consecutive < p.failover.after_consecutive_failures) {
    steps.push(`retry on ${i.failed.model}: transient failure ${i.failed.consecutive} of ${p.failover.after_consecutive_failures} before failover`);
  } else if (i.reason === "retry" && i.failed && i.failed.model === p.tiers[tier] && isTransient(p, i.failed.error)) {
    const other: TierName = tier === "strong" ? "cheap" : "strong";
    tier = other;
    rule = "failover";
    steps.push(`failover: ${i.failed.model} failed (${i.failed.error.slice(0, 80)}) -> ${p.tiers[other]}`);
  }

  if (floor && TIER_RANK[tier] < TIER_RANK[floor.min_tier]) {
    tier = maxTier(tier, floor.min_tier);
    rule = floor.id;
    steps.push(`${floor.id}: a path matches ${floor.path_globs.join(" | ")} -> at least ${floor.min_tier}`);
  }

  let stepUpBlocked = false;
  let floorBlocked = false;
  const target = p.tiers[tier];
  const targetProvider = target.split("/")[0];
  const foreign = f.turnToolCallModels.filter((m) => m !== target);
  if (i.currentModel && target !== i.currentModel && p.provider_constraints.needs_own_thought_signatures.includes(targetProvider) && foreign.length > 0) {
    const back = (Object.keys(p.tiers) as TierName[]).find((t) => p.tiers[t] === i.currentModel);
    if (back) {
      stepUpBlocked = TIER_RANK[tier] > TIER_RANK[back];
      floorBlocked = !!floor && TIER_RANK[back] < TIER_RANK[floor.min_tier];
      steps.push(`no_switch:thought_signature: ${target} needs its own thought signatures but ${foreign.join(", ")} made tool calls in this turn (HTTP 400 observed); stays on ${i.currentModel}${stepUpBlocked ? "; sub-tasks go to the strong tier" : ""}${floorBlocked ? `; FLOOR ${floor!.id} NOT MET` : ""}`);
      tier = back;
      rule = "no_switch:thought_signature";
    }
  }

  const model = p.tiers[tier];
  const action = i.currentModel == null ? "first" : i.currentModel === model ? "stay" : "switch";
  if (action === "switch" && (!estimate || estimateTarget !== model)) {
    // Every switch is priced before it happens, including forced ones (floor, step-up, failover).
    estimate = i.estimateFor(model);
    estimateTarget = estimate ? model : null;
  }
  if (rule === "no_switch:thought_signature" && !estimate) {
    // Price the refused switch too: the trace then shows what staying cost against moving.
    estimate = i.estimateFor(target);
    estimateTarget = estimate ? target : null;
  }
  return { tier, model, effort: p.effort[tier], rule, steps, floor_id: floor?.id ?? null, floor_tier: floor?.min_tier ?? null, action, estimate, estimate_target: estimateTarget, step_up_blocked: stepUpBlocked, floor_blocked: floorBlocked };
}

export function isTransient(p: Policy, error: string): boolean {
  const e = error.toLowerCase();
  return p.failover.error_patterns.some((pat) => e.includes(pat.toLowerCase()));
}

/** Update the router state after a decision has been made for call `callIndex`. */
export function advanceState(s: RouterState, d: Decision, signalsActive: number, callIndex: number): RouterState {
  const switched = d.action === "switch";
  return {
    tier: d.tier,
    lastSwitchCall: switched ? callIndex : s.lastSwitchCall,
    calmCalls: switched || signalsActive > 0 ? 0 : s.calmCalls + 1,
    switches: s.switches + (switched ? 1 : 0),
    costSoFarUsd: s.costSoFarUsd,
    stepUpBlocked: s.stepUpBlocked || d.step_up_blocked,
  };
}

/**
 * What a switch from `from` to `to` throws away, in words for the trace and /route.
 * Facts behind each line: Pi 1.8.0 drops another model's thinking blocks from the history it sends
 * after a switch; a different provider means a different request format (Gemini generateContent vs
 * OpenAI-style chat completions) so no part of the cached prefix carries over; the new model starts
 * with a cold cache.
 */
export function switchLosses(
  from: string | null,
  to: string,
  ctx: { cachedTokensOnFrom: number; hasThinking: boolean; prefixTokens: number },
): string[] {
  if (!from || from === to) return [];
  const out: string[] = [];
  const fp = from.split("/")[0];
  const tp = to.split("/")[0];
  if (ctx.cachedTokensOnFrom > 0) out.push(`prompt cache on ${from}: ${ctx.cachedTokensOnFrom} tokens were read from cache on the last call`);
  out.push(`${to} starts cold: the whole ${ctx.prefixTokens}-token prefix is paid as uncached input on the next call`);
  if (ctx.hasThinking) out.push(`thinking blocks from ${from} are not sent to ${to} (Pi drops another model's thinking)`);
  if (fp !== tp) out.push(`provider change ${fp} -> ${tp}: tool calls and reasoning are re-serialised in the other provider's format`);
  return out;
}
