// Routing engines. An engine ADVISES a tier with a confidence; it never picks the final model.
// The policy (policy.ts) decides, and applies floors after the engine has answered.
//
// Three engines implement the same RoutingEngine interface, so they swap with ROUTE_ENGINE and
// no change to the policy file:
//   rules    no LLM. Keywords in the task text, decided once per task (like a per-thread router).
//   signals  no LLM. A hand-set logistic score over session features, re-evaluated every call.
//   classifier  LLM decision model, through Pi's ctx.modelRegistry.classify(): asked a typed
//            "cheap or strong" question about the task and the session's recent signals. Default
//            model Cloudflare's Clef (@cf/cloudflare/clef) on Workers AI; TypeSafe's Jev uses the same
//            API but Cloudflare bills it as a provider model (HTTP 402 without paid credits, observed
//            2026-12-11), so it is configurable, not the default.
// Engine settings live in plugin/engines/<name>.json, not in the policy file. A confidence below the
// policy's min_engine_confidence (e.g. Jev unreachable, confidence 0) makes the policy use its default tier.
import type { SessionFeatures } from "./features.ts";

export type TierName = "cheap" | "strong";
export const TIER_RANK: Record<TierName, number> = { cheap: 1, strong: 2 };

export interface EngineAdvice {
  engine: string;
  tier: TierName;
  /** Suggested reasoning effort (Pi thinking level). Advice only: the policy sets effort per tier. */
  effort: string;
  confidence: number; // 0..1
  reason: string;
  /** Engine-specific detail for the trace, e.g. Jev's probabilities or the signals score. */
  detail?: Record<string, unknown>;
  /** Provider-reported usage of an LLM engine's own call, if it made one. */
  usage?: { input: number; output: number } | null;
  /** True when the engine reused an earlier answer instead of computing a new one. */
  cached?: boolean;
}

export interface RoutingEngine {
  readonly name: string;
  advise(f: SessionFeatures, io?: EngineIO): Promise<EngineAdvice>;
}

/** What an engine may reach outside itself. Only the jev engine uses it. */
export interface EngineIO {
  classify?: (provider: string, model: string, state: Record<string, unknown>, question: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
}

// ---------------------------------------------------------------- rules engine (no LLM)

export interface RulesEngineConfig {
  strong_keywords: string[];
  cheap_keywords: string[];
  default_tier: TierName;
  default_confidence: number;
}

export class RulesEngine implements RoutingEngine {
  readonly name = "rules";
  private readonly cfg: RulesEngineConfig;
  constructor(cfg: RulesEngineConfig) {
    this.cfg = cfg;
  }

  async advise(f: SessionFeatures): Promise<EngineAdvice> {
    const words = new Set(f.taskText.toLowerCase().match(/[a-z0-9_]+/g) ?? []);
    const strong = this.cfg.strong_keywords.filter((k) => words.has(k));
    const cheap = this.cfg.cheap_keywords.filter((k) => words.has(k));
    if (strong.length > cheap.length) {
      return { engine: this.name, tier: "strong", effort: "medium", confidence: Math.min(0.95, 0.6 + 0.1 * strong.length), reason: `task text names ${strong.join(", ")}` };
    }
    if (cheap.length > 0 && strong.length === 0) {
      return { engine: this.name, tier: "cheap", effort: "medium", confidence: Math.min(0.95, 0.6 + 0.1 * cheap.length), reason: `task text names ${cheap.join(", ")}` };
    }
    return { engine: this.name, tier: this.cfg.default_tier, effort: "medium", confidence: this.cfg.default_confidence, reason: "no decisive keywords in the task text" };
  }
}

// ---------------------------------------------------------------- signals engine (no LLM)

export interface SignalsEngineConfig {
  /** Logistic score p(strong) = sigmoid(bias + sum w_i * x_i). Hand-set, not trained. */
  bias: number;
  weights: {
    failed_commands_recent: number; // failed shell commands among the last 3 (0..3)
    failing_tests: number;          // 1 if the latest test run failed
    max_edits_one_file: number;     // edits to the most-edited file, capped at 5
    calls_since_progress: number;   // calls since the last successful edit, capped at 10
    context_ktokens: number;        // prompt size in thousands of tokens, capped at 100
  };
}

export class SignalsEngine implements RoutingEngine {
  readonly name = "signals";
  private readonly cfg: SignalsEngineConfig;
  constructor(cfg: SignalsEngineConfig) {
    this.cfg = cfg;
  }

  score(f: SessionFeatures): { p: number; x: Record<string, number> } {
    const x = {
      failed_commands_recent: f.failedCommandsRecent,
      failing_tests: f.failingTests ? 1 : 0,
      max_edits_one_file: Math.min(5, f.maxEditsOneFile),
      calls_since_progress: Math.min(10, f.callsSinceProgress),
      context_ktokens: Math.min(100, f.contextTokens / 1000),
    };
    const w = this.cfg.weights;
    const z = this.cfg.bias + (Object.keys(w) as (keyof typeof w)[]).reduce((s, k) => s + w[k] * x[k], 0);
    return { p: 1 / (1 + Math.exp(-z)), x };
  }

  async advise(f: SessionFeatures): Promise<EngineAdvice> {
    if (f.callIndex === 0) {
      // No session evidence before the first response: abstain, so the policy's default tier applies.
      return { engine: this.name, tier: "strong", effort: "medium", confidence: 0, reason: "no session evidence yet (first call): abstains" };
    }
    const { p, x } = this.score(f);
    const tier: TierName = p >= 0.5 ? "strong" : "cheap";
    return {
      engine: this.name,
      tier,
      effort: p >= 0.85 ? "high" : "medium",
      confidence: round3(Math.abs(p - 0.5) * 2),
      reason: `p(strong)=${p.toFixed(2)} from session features`,
      detail: { p_strong: round3(p), x },
    };
  }
}

// ---------------------------------------------------------------- classifier engine (LLM decision model)

export interface ClassifierEngineConfig {
  /** Pi classifier model, e.g. cloudflare-workers-ai + @cf/cloudflare/clef. */
  provider: string;
  model: string;
  /** Re-ask Jev at most every N calls unless the active signals change. */
  reask_every_calls: number;
  max_task_chars: number;
  timeout_ms: number;
}

export class ClassifierEngine implements RoutingEngine {
  readonly name = "classifier";
  private last: { key: string; call: number; advice: EngineAdvice } | null = null;
  private readonly cfg: ClassifierEngineConfig;
  constructor(cfg: ClassifierEngineConfig) {
    this.cfg = cfg;
  }

  async advise(f: SessionFeatures, io?: EngineIO): Promise<EngineAdvice> {
    const key = f.activeSignals.join(",");
    if (this.last && this.last.key === key && f.callIndex - this.last.call < this.cfg.reask_every_calls) {
      return { ...this.last.advice, cached: true, usage: null };
    }
    if (!io?.classify) {
      return { engine: this.name, tier: "cheap", effort: "medium", confidence: 0, reason: "classifier not reachable (no classifier model with credentials)", usage: null };
    }
    const state = {
      task: f.taskText.slice(0, this.cfg.max_task_chars),
      session: {
        calls_so_far: f.callIndex,
        failed_commands_in_last_3: f.failedCommandsRecent,
        latest_test_run_failed: f.failingTests,
        most_edits_to_one_file: f.maxEditsOneFile,
        calls_since_last_successful_edit: f.callsSinceProgress,
        prompt_tokens: f.contextTokens,
      },
    };
    const question = {
      tier: {
        type: "choice",
        instructions:
          "A coding agent is working on `task`. `session` describes its progress so far. Which model tier should make the agent's next call?",
        criteria: {
          cheap: "Routine next step: reading files, searching, a simple edit, or re-running tests that are expected to pass",
          strong: "Demanding next step: debugging failing tests or commands, a subtle or cross-cutting change, or repeated attempts without progress",
        },
      },
    };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), this.cfg.timeout_ms);
    try {
      const r = await io.classify(this.cfg.provider, this.cfg.model, state, question, ac.signal);
      const a = r?.answers?.tier;
      if (r?.stopReason !== "stop" || a?.type !== "choice") {
        return { engine: this.name, tier: "cheap", effort: "medium", confidence: 0, reason: `classifier gave no answer (${r?.stopReason ?? "unknown"}${r?.errorMessage ? `: ${String(r.errorMessage).slice(0, 120)}` : ""})`, usage: usageOf(r) };
      }
      const pStrong = Number(a.probabilities?.strong ?? 0);
      const advice: EngineAdvice = {
        engine: this.name,
        tier: pStrong >= 0.5 ? "strong" : "cheap",
        effort: "medium",
        confidence: round3(Math.abs(pStrong - 0.5) * 2),
        reason: `${this.cfg.model} p(strong)=${pStrong.toFixed(2)}`,
        detail: { model: `${this.cfg.provider}/${this.cfg.model}`, p_strong: round3(pStrong), model_confidence: a.confidence ?? null, priced_input_per_mtok: r?.priced_input_per_mtok ?? null },
        usage: usageOf(r),
      };
      this.last = { key, call: f.callIndex, advice };
      return advice;
    } catch (e) {
      return { engine: this.name, tier: "cheap", effort: "medium", confidence: 0, reason: `classifier call failed: ${String(e).slice(0, 160)}`, usage: null };
    } finally {
      clearTimeout(timer);
    }
  }
}

function usageOf(r: any): { input: number; output: number } | null {
  const u = r?.usage;
  return u ? { input: Number(u.input ?? 0), output: Number(u.output ?? 0) } : null;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function makeEngine(name: string, configs: Record<string, any>): RoutingEngine {
  if (name === "rules") return new RulesEngine(configs.rules);
  if (name === "signals") return new SignalsEngine(configs.signals);
  if (name === "classifier") return new ClassifierEngine(configs.classifier);
  throw new Error(`unknown engine ${name} (rules | signals | classifier)`);
}
