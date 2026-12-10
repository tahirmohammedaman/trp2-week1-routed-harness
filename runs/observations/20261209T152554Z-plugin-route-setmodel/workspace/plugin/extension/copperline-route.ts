// copperline-route v0: a Pi 1.8.0 extension that routes each prompt to a model tier.
//
//   engine (advice) -> policy (floors, applied after the engine) -> stay/switch estimate
//   -> pi.setModel() when switching -> one JSONL decision record per prompt, completed
//   with the provider-reported usage of the call that actually ran.
//
// Load:  pi -e plugin/extension/copperline-route.ts
// Env:   ROUTE_POLICY  path to route-policy.json (default: ../policy/route-policy.json)
//        ROUTE_RECORDS path to the JSONL decision log (default: <cwd>/route-decisions.jsonl)
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyTask, RulesEngine, type RoutingEngine } from "../src/engine.ts";
import { applyPolicy, validatePolicy, type Policy } from "../src/policy.ts";
import { estimate, type Estimate } from "../src/estimator.ts";

type Usage = { input?: number; output?: number; cacheRead?: number; cacheWrite?: number; totalTokens?: number; cost?: { total?: number } };

interface Pending {
  record: Record<string, unknown>;
  requestedModel: string;
  rawCached: number | null;
  rawCachedField: string | null;
}

function here(): string {
  try {
    return dirname(fileURLToPath(import.meta.url));
  } catch {
    return __dirname;
  }
}

function loadPolicy(): { policy: Policy; path: string } {
  const path = process.env.ROUTE_POLICY ?? resolve(here(), "../policy/route-policy.json");
  return { policy: validatePolicy(JSON.parse(readFileSync(path, "utf8"))), path };
}

/** Pull a provider's own cached-token count out of a raw stream event, by provider field name. */
function rawCachedFrom(data: any): { n: number; field: string } | null {
  const u = data?.usage ?? data?.x_groq?.usage;
  if (u?.prompt_tokens_details?.cached_tokens != null) return { n: u.prompt_tokens_details.cached_tokens, field: "usage.prompt_tokens_details.cached_tokens" };
  if (u?.input_tokens_details?.cached_tokens != null) return { n: u.input_tokens_details.cached_tokens, field: "usage.input_tokens_details.cached_tokens" };
  if (u?.cache_read_input_tokens != null) return { n: u.cache_read_input_tokens, field: "usage.cache_read_input_tokens" };
  const g = data?.usageMetadata;
  if (g?.cachedContentTokenCount != null) return { n: g.cachedContentTokenCount, field: "usageMetadata.cachedContentTokenCount" };
  return null;
}

export default function (pi: any) {
  let { policy, path: policyPath } = loadPolicy();
  const engine: RoutingEngine = new RulesEngine(policy.rules_engine);
  let pending: Pending | null = null;
  let last: Record<string, unknown> | null = null;
  let lastCallAt: number | null = null;
  let lastUsage: Usage | null = null;
  let seq = 0;

  const recordsPath = (ctx: any) => process.env.ROUTE_RECORDS ?? join(ctx?.cwd ?? process.cwd(), "route-decisions.jsonl");
  const modelKey = (m: any) => (m ? `${m.provider}/${m.id}` : "none");

  pi.on("before_agent_start", async (event: any, ctx: any) => {
    if (event.messageType !== "user") return;
    const t0 = Date.now();
    const task = classifyTask(String(event.prompt ?? ""));
    const advice = engine.advise(task);
    const decided = applyPolicy(policy, task, advice);
    const current = modelKey(ctx.model);
    const tiers = policy.lanes[policy.active_lane].tiers;
    const currentTier = Number(Object.keys(tiers).find((t) => tiers[t] === current) ?? 0);

    let est: Estimate | null = null;
    let action: "stay" | "switch" = "stay";
    let why = "already on the policy model";
    if (decided.model !== current) {
      const cur = policy.models[current];
      const tgt = policy.models[decided.model];
      const prefix = (lastUsage?.input ?? 0) + (lastUsage?.cacheRead ?? 0);
      const since = lastCallAt == null ? null : (t0 - lastCallAt) / 1000;
      if (cur && tgt) {
        est = estimate(cur, tgt, { prefixTokens: prefix, newTokens: 200, outputTokens: lastUsage?.output ?? 400 }, since, policy.switching.horizon_calls);
      }
      const forcedByFloor = decided.rule.startsWith("floor:") && decided.tier > currentTier;
      if (forcedByFloor && policy.switching.floors_force_switch) {
        action = "switch"; why = `floor ${decided.rule} requires tier ${decided.tier}`;
      } else if (currentTier === 0 || !cur) {
        action = "switch"; why = "current model not in this lane";
      } else if (decided.tier > currentTier) {
        action = "switch"; why = "engine asks for a stronger tier";
      } else if (est && est.cheaper === "switch" && est.stay_usd - est.switch_usd >= policy.switching.min_savings_usd) {
        action = "switch"; why = `switch saves $${(est.stay_usd - est.switch_usd).toFixed(6)} over ${est.horizon} calls`;
      } else {
        why = est ? `stay is cheaper or saving below threshold (stay $${est.stay_usd}, switch $${est.switch_usd})` : "no price data; stay";
      }
    }

    let setModelOk: boolean | null = null;
    if (action === "switch") {
      const [provider, ...rest] = decided.model.split("/");
      const model = ctx.modelRegistry?.find?.(provider, rest.join("/"));
      setModelOk = model ? await pi.setModel(model) : false;
      if (!setModelOk) why += " (setModel failed: model or auth not available)";
    }

    seq += 1;
    pending = {
      requestedModel: action === "switch" ? decided.model : current,
      rawCached: null,
      rawCachedField: null,
      record: {
        ts: new Date(t0).toISOString(),
        seq,
        policy_version: policy.policy_version,
        lane: policy.active_lane,
        task_path: task.taskPath,
        paths: task.paths,
        engine: advice.engine,
        engine_tier: advice.tier,
        engine_conf: advice.confidence,
        engine_reason: advice.reason,
        rule_fired: decided.rule,
        floor: decided.floor,
        from_model: current,
        policy_model: decided.model,
        action,
        why,
        set_model_ok: setModelOk,
        model_after_set: modelKey(ctx.model),
        estimate: est,
      },
    };
  });

  pi.on("provider_stream_event", (event: any) => {
    if (!pending) return;
    const r = rawCachedFrom(event?.data);
    if (r) {
      pending.rawCached = r.n;
      pending.rawCachedField = r.field;
    }
  });

  pi.on("message_end", (event: any, ctx: any) => {
    const m = event.message;
    if (!pending || m?.role !== "assistant") return;
    const served = `${m.provider}/${m.model}`;
    const u: Usage = m.usage ?? {};
    const rec = {
      ...pending.record,
      served_model: served,
      served_matches_request: served === pending.requestedModel,
      usage: { input_uncached: u.input ?? null, cache_read: u.cacheRead ?? null, cache_write: u.cacheWrite ?? null, output: u.output ?? null, pi_cost_usd: u.cost?.total ?? null },
      provider_cached_raw: pending.rawCached,
      provider_cached_field: pending.rawCachedField,
      stop_reason: m.stopReason ?? null,
      error: m.errorMessage ?? null,
    };
    try {
      appendFileSync(recordsPath(ctx), JSON.stringify(rec) + "\n");
    } catch (e) {
      ctx?.ui?.notify?.(`copperline-route: cannot write decision record: ${e}`, "error");
    }
    last = rec;
    lastCallAt = Date.now();
    lastUsage = u;
    pending = null;
  });

  pi.registerCommand("route", {
    description: "copperline-route: show the last routing decision (/route), the policy (/route policy) or reload it (/route reload)",
    handler: async (args: string, ctx: any) => {
      const a = String(args ?? "").trim();
      if (a === "reload") {
        try {
          ({ policy, path: policyPath } = loadPolicy());
          ctx.ui.notify(`route policy ${policy.policy_version} reloaded from ${policyPath}; floors: ${policy.floors.map((f) => `${f.id}>=${f.min_tier}`).join(", ")}`, "info");
        } catch (e) {
          ctx.ui.notify(String(e), "error");
        }
        return;
      }
      if (a === "policy") {
        const tiers = policy.lanes[policy.active_lane].tiers;
        ctx.ui.notify(`policy ${policy.policy_version} lane ${policy.active_lane}: tier3 ${tiers["3"]}, tier2 ${tiers["2"]}, tier1 ${tiers["1"]}; floors ${policy.floors.map((f) => `${f.id}>=${f.min_tier} on ${f.path_globs.join("|")}`).join("; ")}`, "info");
        return;
      }
      if (!last) {
        ctx.ui.notify("copperline-route: no decision yet in this session", "info");
        return;
      }
      const l: any = last;
      const e = l.estimate ? ` | est. stay $${l.estimate.stay_usd} switch $${l.estimate.switch_usd}` : "";
      ctx.ui.notify(
        `model ${l.served_model} | rule ${l.rule_fired} | floor ${l.floor} | engine ${l.engine} tier ${l.engine_tier} conf ${l.engine_conf} | ${l.action}: ${l.why}${e} | cached ${l.usage.cache_read} uncached ${l.usage.input_uncached}`,
        "info",
      );
    },
  });
}
