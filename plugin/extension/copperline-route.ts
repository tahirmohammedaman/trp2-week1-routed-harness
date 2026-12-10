// copperline-route v0: a Pi 1.8.0 extension that routes each prompt to a model tier.
//
//   engine (advice) -> policy (floors, applied after the engine) -> stay/switch estimate
//   -> pi.setModel() when switching -> one JSONL record per provider call, carrying the
//   decision and the provider-reported usage of that call.
//
// Load:  pi -e plugin/extension/copperline-route.ts
// Env:   ROUTE_POLICY  path to route-policy.json (default: ../policy/route-policy.json)
//        ROUTE_RECORDS path to the JSONL log (default: <cwd>/route-decisions.jsonl)
//
// Record kinds (field "kind"):
//   call            one per assistant message_end, i.e. per provider attempt, retries included
//   model_select    every model change, whoever made it (this plugin, /model, RPC set_model)
//   compact         a finished compaction (reason, tokens before)
//   cache_warming   Pi's own idle cache-refresh decisions
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyTask, RulesEngine, type RoutingEngine } from "../src/engine.ts";
import { applyPolicy, validatePolicy, type Policy } from "../src/policy.ts";
import { estimate, type Estimate } from "../src/estimator.ts";
import {
  cacheEvidence, hasUsageBlock, payloadSummary, rawCachedFrom, recordCall,
  type CacheLedger, type CallUsage, type PayloadSummary,
} from "../src/records.ts";

interface Decision {
  decision_id: string;
  fields: Record<string, unknown>;
  requestedModel: string;
  calls: number;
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

export default function (pi: any) {
  let { policy, path: policyPath } = loadPolicy();
  let engine: RoutingEngine = new RulesEngine(policy.rules_engine);
  const ledger: CacheLedger = {};
  let decision: Decision | null = null;
  let last: Record<string, unknown> | null = null;
  let lastOk: { at: number; usage: CallUsage; model: string } | null = null;
  let payload: PayloadSummary | null = null;
  let raw: { n: number | null; field: string | null; usageSeen: boolean } = { n: null, field: null, usageSeen: false };
  let seq = 0;
  let recordsPath = process.env.ROUTE_RECORDS ?? join(process.cwd(), "route-decisions.jsonl");

  const modelKey = (m: any) => (m ? `${m.provider}/${m.id}` : "none");
  const minPrefix = (key: string) => policy.models[key]?.min_cache_prefix_tokens ?? null;
  const write = (rec: Record<string, unknown>, ctx?: any) => {
    try {
      appendFileSync(recordsPath, JSON.stringify(rec) + "\n");
    } catch (e) {
      ctx?.ui?.notify?.(`copperline-route: cannot write record: ${e}`, "error");
    }
  };

  pi.on("session_start", (_e: any, ctx: any) => {
    if (!process.env.ROUTE_RECORDS && ctx?.cwd) recordsPath = join(ctx.cwd, "route-decisions.jsonl");
  });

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
      const u = lastOk?.usage;
      const prefix = (u?.input ?? 0) + (u?.cacheRead ?? 0) + (u?.cacheWrite ?? 0);
      const since = lastOk == null ? null : (t0 - lastOk.at) / 1000;
      if (cur && tgt) {
        est = estimate(cur, tgt, { prefixTokens: prefix, newTokens: 200, outputTokens: u?.output ?? 400 }, since,
          policy.switching.horizon_calls, cacheEvidence(ledger, current), cacheEvidence(ledger, decided.model));
      }
      const saving = est ? est.stay_usd - est.switch_usd : 0;
      if (decided.floor_id && decided.tier > currentTier && policy.switching.floors_force_switch) {
        action = "switch"; why = `${decided.floor_id} requires tier ${decided.tier}`;
      } else if (currentTier === 0 || !cur) {
        action = "switch"; why = "current model is not in the active lane";
      } else if (decided.tier > currentTier) {
        action = "switch"; why = "engine asks for a stronger tier";
      } else if (!est) {
        why = "no price data; stay";
      } else if (est.cheaper === "switch" && saving >= policy.switching.min_savings_usd) {
        action = "switch"; why = `switch saves $${saving.toFixed(6)} over ${est.horizon} calls`;
      } else if (est.cheaper === "switch") {
        why = `switch would save only $${saving.toFixed(6)}, below the $${policy.switching.min_savings_usd} threshold`;
      } else {
        why = `stay is cheaper by $${(-saving).toFixed(6)} over ${est.horizon} calls (${est.stay_warm ? "warm" : "cold"} cache, evidence ${est.stay_evidence})`;
      }
    }

    let setModelOk: boolean | null = null;
    if (action === "switch") {
      const [provider, ...rest] = decided.model.split("/");
      const model = ctx.modelRegistry?.find?.(provider, rest.join("/"));
      setModelOk = model ? await pi.setModel(model) : false;
      if (!setModelOk) why += " (setModel failed: model or its API key not available)";
    }

    seq += 1;
    decision = {
      decision_id: `d${t0.toString(36)}-${seq}`,
      requestedModel: action === "switch" && setModelOk ? decided.model : current,
      calls: 0,
      fields: {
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
        floor_id: decided.floor_id,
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

  pi.on("before_provider_request", (event: any) => {
    try {
      payload = payloadSummary(event?.payload);
    } catch {
      payload = null;
    }
    raw = { n: null, field: null, usageSeen: false };
    return undefined; // never change the payload
  });

  pi.on("provider_stream_event", (event: any) => {
    const d = event?.data;
    if (hasUsageBlock(d)) raw.usageSeen = true;
    const r = rawCachedFrom(d);
    if (r) {
      raw.n = r.n;
      raw.field = r.field;
    }
  });

  pi.on("message_end", (event: any, ctx: any) => {
    const m = event.message;
    if (m?.role !== "assistant") return;
    const served = `${m.provider}/${m.model}`;
    const u: CallUsage = m.usage ?? {};
    const failed = m.stopReason === "error" || m.stopReason === "aborted";
    if (decision) decision.calls += 1;
    const rec = {
      kind: "call",
      ts: new Date().toISOString(),
      decision_id: decision?.decision_id ?? null,
      call_index: decision?.calls ?? null,
      ...(decision?.fields ?? { note: "call outside a routed prompt" }),
      served_model: served,
      served_matches_request: decision ? served === decision.requestedModel : null,
      usage: {
        input_uncached: u.input ?? null,
        cache_read: u.cacheRead ?? null,
        cache_write: u.cacheWrite ?? null,
        output: u.output ?? null,
        pi_cost_usd: u.cost?.total ?? null,
      },
      provider_cached_raw: raw.n,
      provider_cached_field: raw.field ?? (raw.usageSeen ? "absent from provider usage" : null),
      payload,
      stop_reason: m.stopReason ?? null,
      error: m.errorMessage ? String(m.errorMessage).slice(0, 300) : null,
      used_for_estimates: !failed,
    };
    write(rec, ctx);
    last = rec;
    if (!failed) {
      const now = Date.now();
      recordCall(ledger, served, u, minPrefix(served), now);
      lastOk = { at: now, usage: u, model: served };
    }
  });

  // Pi ends the agent run after a failed attempt and auto-retries without a new before_agent_start
  // (observed: agent_end {willRetry: true} -> auto_retry_start -> agent_start -> retry). Keep the
  // decision across that gap so the retry is recorded as call_index 2 of the same decision. willRetry
  // is not in types.d.ts' AgentEndEvent, so when it is absent fall back to "the last call failed".
  pi.on("agent_end", (event: any) => {
    const lastFailed = !!decision && last?.decision_id === decision.decision_id && last?.stop_reason === "error";
    const willRetry = typeof event?.willRetry === "boolean" ? event.willRetry : lastFailed;
    if (!willRetry) decision = null;
  });

  pi.on("model_select", (event: any, ctx: any) => {
    write({ kind: "model_select", ts: new Date().toISOString(), from: modelKey(event.previousModel), to: modelKey(event.model), source: event.source, during_decision: decision?.decision_id ?? null }, ctx);
  });

  pi.on("session_compact", (event: any, ctx: any) => {
    const c = event.compactionEntry ?? {};
    write({ kind: "compact", ts: new Date().toISOString(), reason: event.reason, will_retry: event.willRetry, tokens_before: c.tokensBefore ?? null, summary_chars: typeof c.summary === "string" ? c.summary.length : null, summary_call_usage: c.usage ?? null }, ctx);
  });

  pi.on("cache_warming_decision", (event: any, ctx: any) => {
    write({ kind: "cache_warming", ts: new Date().toISOString(), model: modelKey(ctx?.model), action: event.action, warm_cost: event.warmCost, miss_cost: event.missCost, continuation_probability: event.continuationProbability }, ctx);
  });

  pi.registerCommand("route", {
    description: "copperline-route: /route (last call), /route policy, /route cache, /route reload",
    handler: async (args: string, ctx: any) => {
      const a = String(args ?? "").trim();
      if (a === "reload") {
        try {
          ({ policy, path: policyPath } = loadPolicy());
          engine = new RulesEngine(policy.rules_engine);
          ctx.ui.notify(`route policy ${policy.policy_version} reloaded from ${policyPath}; floors: ${policy.floors.map((f) => `${f.id}>=${f.min_tier}`).join(", ")}`, "info");
        } catch (e) {
          ctx.ui.notify(`route policy NOT reloaded, keeping ${policy.policy_version}: ${e}`, "error");
        }
        return;
      }
      if (a === "policy") {
        const tiers = policy.lanes[policy.active_lane].tiers;
        ctx.ui.notify(`policy ${policy.policy_version} lane ${policy.active_lane}: tier3 ${tiers["3"]}, tier2 ${tiers["2"]}, tier1 ${tiers["1"]}; floors ${policy.floors.map((f) => `${f.id}>=${f.min_tier} on ${f.path_globs.join("|")}`).join("; ")}`, "info");
        return;
      }
      if (a === "cache") {
        const lines = Object.entries(ledger).map(([k, s]) => `${k}: ${s.calls} calls, ${s.hits} with cached input, last cached ${s.lastCached}, evidence ${cacheEvidence(ledger, k)}`);
        ctx.ui.notify(lines.length ? lines.join(" | ") : "copperline-route: no successful calls yet", "info");
        return;
      }
      if (!last) {
        ctx.ui.notify("copperline-route: no call yet in this session", "info");
        return;
      }
      const l: any = last;
      const e = l.estimate ? ` | est. stay $${l.estimate.stay_usd} switch $${l.estimate.switch_usd}` : "";
      ctx.ui.notify(
        `model ${l.served_model} | rule ${l.rule_fired} | floor ${l.floor}${l.floor_id ? ` (${l.floor_id})` : ""} | engine ${l.engine} tier ${l.engine_tier} conf ${l.engine_conf} | ${l.action}: ${l.why}${e} | cached ${l.usage.cache_read} uncached ${l.usage.input_uncached}${l.stop_reason === "error" ? " | last attempt failed" : ""}`,
        "info",
      );
    },
  });
}
