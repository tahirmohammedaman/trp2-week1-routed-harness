// Routing engines advise a tier; they never pick the final model. The policy
// (policy.ts) applies floors after the engine has answered.
//
// Any engine (the no-LLM rules engine here, a hosted engine later) implements
// RoutingEngine, so the plugin can swap engines without touching policy code.

export type Tier = 1 | 2 | 3;

export interface TaskFeatures {
  /** What the session is doing: review, plan, edit, ... (classified from the prompt). */
  taskPath: string;
  /** Repository paths mentioned in the task, e.g. "payments/refunds.py". */
  paths: string[];
  /** The prompt text the engine may inspect. */
  text: string;
}

export interface EngineAdvice {
  engine: string;
  tier: Tier;
  confidence: number;
  reason: string;
}

export interface RoutingEngine {
  readonly name: string;
  advise(task: TaskFeatures): EngineAdvice;
}

export interface RulesEngineConfig {
  tier3_keywords: string[];
  tier1_keywords: string[];
  default_confidence: number;
}

/** Keyword rules, deterministic, no model call. */
export class RulesEngine implements RoutingEngine {
  readonly name = "rules";
  private readonly cfg: RulesEngineConfig;

  constructor(cfg: RulesEngineConfig) {
    this.cfg = cfg;
  }

  advise(task: TaskFeatures): EngineAdvice {
    const words = new Set(task.text.toLowerCase().match(/[a-z0-9_]+/g) ?? []);
    const hits3 = this.cfg.tier3_keywords.filter((k) => words.has(k));
    const hits1 = this.cfg.tier1_keywords.filter((k) => words.has(k));
    if (hits3.length > hits1.length) {
      return { engine: this.name, tier: 3, confidence: Math.min(0.95, 0.6 + 0.1 * hits3.length), reason: `tier3 keywords: ${hits3.join(",")}` };
    }
    if (hits1.length > 0 && hits3.length === 0) {
      return { engine: this.name, tier: 1, confidence: Math.min(0.95, 0.6 + 0.1 * hits1.length), reason: `tier1 keywords: ${hits1.join(",")}` };
    }
    return { engine: this.name, tier: 2, confidence: this.cfg.default_confidence, reason: "no decisive keywords" };
  }
}

const PATH_RE = /\b([a-z0-9_.-]+\/)+[a-z0-9_.-]*/gi;

/** Classify a prompt into task features. Deliberately simple and inspectable. */
export function classifyTask(text: string): TaskFeatures {
  const lower = text.toLowerCase();
  let taskPath = "edit";
  if (/\breview\b/.test(lower)) taskPath = "review";
  else if (/\b(plan|design)\b/.test(lower)) taskPath = "plan";
  else if (/\b(summari[sz]e|explain)\b/.test(lower)) taskPath = "summarize";
  // A path at the end of a sentence must not keep the full stop ("auth/session.ts." -> "auth/session.ts").
  const paths = Array.from(new Set((text.match(PATH_RE) ?? []).map((p) => p.replace(/[.,;:]+$/, ""))));
  return { taskPath, paths, text };
}
