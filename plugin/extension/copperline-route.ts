// copperline-route v1: a Pi 1.8.0 extension that routes every LLM call, and every sub-task, to a
// model tier.
//
//   Pi asks the virtual model copperline/auto for a physical model before EVERY request
//   (ModelRouteRequest: user | continuation | retry | direct). For each request:
//     features (src/features.ts) -> engine advice (src/engine.ts: rules | signals | jev)
//     -> policy (src/router.ts, floors last) -> stay/switch estimate (src/estimator.ts)
//     -> the physical model + effort for this one call.
//   After the call, the decision is written as one JSONL record joined with the usage the provider
//   reported for that call. A compaction resets the cache ledger. The final agent_end writes the
//   receipt. route_subtask hands a written spec to a fresh Pi process on the sub-task tier.
//
// Load:  pi -e plugin/extension/copperline-route.ts --provider copperline --model auto
// Env:   ROUTE=off           kill switch: every call goes to the policy's pinned model (config A)
//        ROUTE_ENGINE        rules | signals | classifier (default signals)
//        ROUTE_POLICY        path to route-policy.json (default ../policy/route-policy.json)
//        ROUTE_RECORDS       JSONL decision records (default <cwd>/route-decisions.jsonl)
//        ROUTE_RECEIPT       receipt JSON (default <cwd>/route-receipt.json)
//        ROUTE_SUBTASK_DIR   where sub-task transcripts go (default <cwd>/route-subtasks)
//
// Record kinds: plugin_loaded, decision (one per routed call, with usage), direct (a request outside
// the agent loop, e.g. a compaction summary), compact, model_select, subtask, receipt, route_toggle.
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { makeEngine, type EngineAdvice, type EngineIO, type RoutingEngine } from "../src/engine.ts";
import { extractFeatures, textOf, type SessionFeatures } from "../src/features.ts";
import { priceUsage, splitModelKey, tierOf, validatePolicy, type Policy } from "../src/policy.ts";
import { estimate, type Estimate } from "../src/estimator.ts";
import { advanceState, decide, initialState, switchLosses, type Decision, type RouterState } from "../src/router.ts";
import { cacheEvidence, hasUsageBlock, payloadSummary, rawCachedFrom, recordCall, type CacheLedger, type CallUsage, type PayloadSummary } from "../src/records.ts";
import { buildReceipt, type CallRow } from "../src/receipt.ts";

export const VIRTUAL_PROVIDER = "copperline";
export const VIRTUAL_ID = "auto";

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

function loadEngine(name: string): RoutingEngine {
  const cfg = JSON.parse(readFileSync(resolve(here(), `../engines/${name}.json`), "utf8"));
  return makeEngine(name, { [name]: cfg });
}

const key = (m: any) => (m ? `${m.provider}/${m.id}` : null);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** Rough token count of what is new since the last assistant response (for the estimate only). */
function newTokensSinceLastResponse(messages: readonly any[]): number {
  const i = messages.map((m) => m?.role).lastIndexOf("assistant");
  const tail = messages.slice(i + 1);
  const chars = tail.reduce((n, m) => n + (typeof m?.content === "string" ? m.content.length : JSON.stringify(m?.content ?? "").length), 0);
  return Math.ceil(chars / 4);
}

export default function (pi: any) {
  let { policy, path: policyPath } = loadPolicy();
  const engineName = process.env.ROUTE_ENGINE ?? "signals";
  let engine: RoutingEngine = loadEngine(engineName);
  let off = process.env.ROUTE === "off";
  let recordsPath = process.env.ROUTE_RECORDS ?? join(process.cwd(), "route-decisions.jsonl");
  let receiptPath = process.env.ROUTE_RECEIPT ?? join(process.cwd(), "route-receipt.json");
  let subtaskDir = process.env.ROUTE_SUBTASK_DIR ?? join(process.cwd(), "route-subtasks");

  let ledger: CacheLedger = {};
  let coldReason: string | null = null; // set by a compaction, cleared by the next successful call
  let state: RouterState = initialState();
  let pending: Record<string, any> | null = null;
  let lastOk: { at: number; usage: CallUsage; model: string } | null = null;
  let payload: PayloadSummary | null = null;
  let raw: { n: number | null; field: string | null; usageSeen: boolean } = { n: null, field: null, usageSeen: false };
  const recent: Record<string, any>[] = [];
  const rows: CallRow[] = [];
  const latency: Record<string, number[]> = {};
  let seq = 0;
  let routerOverheadUsd = 0;
  const failStreak: Record<string, number> = {};

  const write = (rec: Record<string, unknown>, ctx?: any) => {
    try {
      mkdirSync(dirname(recordsPath), { recursive: true });
      appendFileSync(recordsPath, JSON.stringify({ ts: new Date().toISOString(), policy_version: policy.policy_version, ...rec }) + "\n");
    } catch (e) {
      ctx?.ui?.notify?.(`copperline-route: cannot write record: ${e}`, "error");
    }
  };

  write({ kind: "plugin_loaded", engine: engine.name, route_off: off, policy_path: policyPath, virtual_model: `${VIRTUAL_PROVIDER}/${VIRTUAL_ID}`, tiers: policy.tiers, pid: process.pid, harbor: process.env.ROUTE_RECORDS?.startsWith("/logs/") ?? false });

  pi.on("session_start", (_e: any, ctx: any) => {
    if (ctx?.cwd) {
      if (!process.env.ROUTE_RECORDS) recordsPath = join(ctx.cwd, "route-decisions.jsonl");
      if (!process.env.ROUTE_RECEIPT) receiptPath = join(ctx.cwd, "route-receipt.json");
      if (!process.env.ROUTE_SUBTASK_DIR) subtaskDir = join(ctx.cwd, "route-subtasks");
    }
  });

  const engineIO = (ctx: any): EngineIO => ({
    classify: async (provider, model, st, question, signal) => {
      const m = ctx.modelRegistry.findOfType?.("classifier", provider, model);
      if (!m) throw new Error(`classifier ${provider}/${model} not in the catalog`);
      const r = await ctx.modelRegistry.classify(m, { state: st, questions: question }, { signal });
      return { ...r, priced_input_per_mtok: m.cost?.input ?? null };
    },
  });

  async function advise(f: SessionFeatures, ctx: any): Promise<EngineAdvice> {
    try {
      return await engine.advise(f, engineIO(ctx));
    } catch (e) {
      return { engine: engine.name, tier: policy.default_tier, effort: policy.effort[policy.default_tier], confidence: 0, reason: `engine error: ${String(e).slice(0, 160)}` };
    }
  }

  function estimateFor(current: string | null, to: string, messages: readonly any[], now: number): Estimate | null {
    if (!current) return null;
    const cur = policy.models[current];
    const tgt = policy.models[to];
    if (!cur || !tgt) return null;
    const u = lastOk?.usage;
    const prefix = (u?.input ?? 0) + (u?.cacheRead ?? 0) + (u?.cacheWrite ?? 0) + (u?.output ?? 0);
    const since = lastOk ? (now - lastOk.at) / 1000 : null;
    return estimate(
      cur, tgt,
      { prefixTokens: prefix, newTokens: newTokensSinceLastResponse(messages), outputTokens: u?.output ?? 400 },
      since, policy.no_switch.horizon_calls, cacheEvidence(ledger, current), cacheEvidence(ledger, to), coldReason,
    );
  }

  pi.registerVirtualModel({
    provider: VIRTUAL_PROVIDER,
    id: VIRTUAL_ID,
    name: "Copperline auto (routed)",
    thinkingLevels: ["off", "minimal", "low", "medium", "high"],
    contextWindow: 1_000_000,
    maxTokens: 65_536,
    async route(request: any, ctx: any) {
      const t0 = Date.now();
      const find = (k: string) => {
        const { provider, id } = splitModelKey(k);
        return ctx.modelRegistry.find(provider, id);
      };

      if (request.reason === "direct") {
        // Outside the agent loop (compaction summary, extension calls): stay where the session is.
        const k = key(request.previous?.model) ?? policy.tiers.strong;
        const model = find(k) ?? find(policy.tiers.strong);
        write({ kind: "direct", model: key(model), why: "request outside the agent loop (e.g. a compaction summary): no routing, stays on the session's current model" }, ctx);
        return { model, thinkingLevel: policy.effort[tierOf(policy, key(model) ?? "") ?? "strong"] };
      }

      const f = extractFeatures(request.messages, policy.step_up.thresholds);
      const advice = off ? { engine: engine.name, tier: "strong" as const, effort: "medium", confidence: 0, reason: "not consulted: routing is off" } : await advise(f, ctx);
      const current = key(request.previous?.model);
      const cheap = find(policy.tiers.cheap);
      const d: Decision = decide({
        policy, features: f, advice, state,
        reason: request.reason,
        failed: request.failed ? { model: key(request.failed.model) ?? "", error: String(request.failed.message?.errorMessage ?? request.failed.message?.stopReason ?? ""), consecutive: failStreak[key(request.failed.model) ?? ""] ?? 1 } : null,
        off,
        strongLatencyMedianMs: median((latency[policy.tiers.strong] ?? []).slice(-3)),
        cheapContextWindow: Number(cheap?.contextWindow ?? 0),
        currentModel: current,
        estimateFor: (to) => estimateFor(current, to, request.messages, t0),
      });

      let model = find(d.model);
      let unavailable: string | null = null;
      if (!model) {
        unavailable = `${d.model} not available (no credentials or not in the catalog)`;
        const other = d.model === policy.tiers.strong ? policy.tiers.cheap : policy.tiers.strong;
        model = find(other);
      }
      const served = key(model) ?? d.model;
      const lastUsage = lastOk?.usage;
      const losses = switchLosses(current, served, {
        cachedTokensOnFrom: current ? ledger[current]?.lastCached ?? 0 : 0,
        hasThinking: !!payload?.has_thinking,
        prefixTokens: f.contextTokens + (lastUsage?.output ?? 0),
      });

      seq += 1;
      pending = {
        kind: "decision",
        decision_id: `d${t0.toString(36)}-${seq}`,
        call_index: f.callIndex,
        route_reason: request.reason,
        engine: advice.engine,
        engine_input: {
          task_chars: f.taskText.length,
          paths: f.paths.slice(0, 20),
          call_index: f.callIndex,
          failed_commands_recent: f.failedCommandsRecent,
          failing_tests: f.failingTests,
          max_edits_one_file: f.maxEditsOneFile,
          calls_since_progress: f.callsSinceProgress,
          context_tokens: f.contextTokens,
          active_signals: f.activeSignals,
        },
        engine_output: { tier: advice.tier, effort: advice.effort, confidence: advice.confidence, reason: advice.reason, detail: advice.detail ?? null, cached: advice.cached ?? false, usage: advice.usage ?? null },
        rule_fired: unavailable ? "model_unavailable" : d.rule,
        steps: unavailable ? [...d.steps, `model_unavailable: ${unavailable}`] : d.steps,
        floor_id: d.floor_id,
        floor_tier: d.floor_tier,
        step_up_blocked: d.step_up_blocked,
        floor_blocked: d.floor_blocked,
        turn_tool_call_models: f.turnToolCallModels,
        from_model: current,
        policy_model: d.model,
        model: served,
        tier: tierOf(policy, served),
        effort: d.effort,
        action: current == null ? "first" : current === served ? "stay" : "switch",
        estimate: d.estimate,
        estimate_target: d.estimate_target,
        // Every decision also carries stay-vs-switch over the horizon against the other tier, whether
        // or not the router considered a switch, so each record shows what the alternative would cost.
        // For a stay, "stay" is the model kept; for a switch, "stay" is the model left.
        estimate_other_tier: (() => {
          if (!current) return null;
          const other = tierOf(policy, current) === "strong" ? policy.tiers.cheap : policy.tiers.strong;
          const target = current === served ? other : served;
          const e = estimateFor(current, target, request.messages, t0);
          return e ? { from: current, to: target, ...e } : null;
        })(),
        switch_loses: losses,
        router_state_before: { ...state },
        decide_ms: Date.now() - t0,
      };
      if (advice.usage) {
        // The decision model's own call, priced at its Pi 1.8.0 catalog rate (Clef $0.24 / Mtok input).
        routerOverheadUsd += (advice.usage.input * Number((advice.detail as any)?.priced_input_per_mtok ?? 0.24)) / 1e6;
      }
      state = advanceState(state, { ...d, action: pending.action, tier: pending.tier ?? d.tier }, f.activeSignals.length, f.callIndex);
      return { model, thinkingLevel: d.effort, state: { tier: state.tier, switches: state.switches } };
    },
  });

  pi.on("before_provider_request", (event: any) => {
    try {
      payload = payloadSummary(event?.payload);
    } catch {
      payload = null;
    }
    raw = { n: null, field: null, usageSeen: false };
    return undefined; // read-only: the plugin never changes the request outside sub-tasks
  });

  pi.on("provider_stream_event", (event: any) => {
    const d = event?.data;
    if (hasUsageBlock(d)) raw.usageSeen = true;
    const r = rawCachedFrom(d);
    if (r) raw = { ...raw, n: r.n, field: r.field };
  });

  pi.on("message_end", (event: any, ctx: any) => {
    const m = event.message;
    if (m?.role !== "assistant") return;
    const served = `${m.provider}/${m.model}`;
    const u: CallUsage = m.usage ?? {};
    const failed = m.stopReason === "error" || m.stopReason === "aborted";
    const price = priceUsage(policy.models[served], u);
    const rec = {
      ...(pending ?? { kind: "call", note: "call not routed by copperline/auto (model pinned or routing not selected)" }),
      served_model: served,
      served_matches_decision: pending ? served === pending.model : null,
      usage: {
        input_uncached: u.input ?? 0,
        cache_read: u.cacheRead ?? 0,
        cache_write: u.cacheWrite ?? 0,
        output: u.output ?? 0,
        reasoning: (u as any).reasoning ?? null,
      },
      reference_cost_usd: price,
      provider_cached_raw: raw.n,
      provider_cached_field: raw.field ?? (raw.usageSeen ? "absent from provider usage" : null),
      payload,
      duration_ms: m.durationMs ?? null,
      stop_reason: m.stopReason ?? null,
      error: m.errorMessage ? String(m.errorMessage).slice(0, 300) : null,
      used_for_estimates: !failed,
    };
    write(rec, ctx);
    recent.push(rec);
    if (recent.length > 50) recent.shift();
    rows.push({ model: served, usage: u, failed, duration_ms: m.durationMs ?? null, switched: rec.action === "switch", routed: !!pending });
    pending = null;
    failStreak[served] = failed ? (failStreak[served] ?? 0) + 1 : 0;
    state = { ...state, costSoFarUsd: state.costSoFarUsd + price.total };
    if (!failed) {
      const now = Date.now();
      recordCall(ledger, served, u, policy.models[served]?.min_cache_prefix_tokens ?? null, now);
      lastOk = { at: now, usage: u, model: served };
      coldReason = null;
      if (m.durationMs != null) (latency[served] ??= []).push(m.durationMs);
    }
  });

  pi.on("session_compact", (event: any, ctx: any) => {
    const c = event.compactionEntry ?? {};
    const before = Object.fromEntries(Object.entries(ledger).map(([k, s]) => [k, s.lastCached]));
    ledger = {}; // a compaction rewrites the history: every model's cached prefix is gone
    coldReason = "compaction"; // so the next estimate prices staying as cold too, and a switch costs nothing extra
    lastOk = lastOk ? { ...lastOk, usage: { input: Number(c.tokensAfter ?? 0) } } : null;
    write({ kind: "compact", reason: event.reason, tokens_before: c.tokensBefore ?? null, cache_reset: true, cached_tokens_lost: before, summary_call_usage: c.usage ?? null }, ctx);
  });

  pi.on("model_select", (event: any, ctx: any) => {
    write({ kind: "model_select", from: key(event.previousModel), to: key(event.model), source: event.source }, ctx);
  });

  pi.on("agent_end", (event: any, ctx: any) => {
    // Pi ends the agent run after a failed attempt and then auto-retries; willRetry is not always set
    // (observed in Harbor runs), so a run whose last call failed is treated as "may retry": the receipt
    // file is still updated, but the `receipt` record is written only after a successful last call.
    const lastFailed = rows.length > 0 && rows[rows.length - 1].failed;
    if (event?.willRetry === true) return;
    const receipt = buildReceipt(policy, rows, { engine: engine.name, routeOff: off, routerOverheadUsd, switches: state.switches });
    try {
      mkdirSync(dirname(receiptPath), { recursive: true });
      writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
    } catch (e) {
      ctx?.ui?.notify?.(`copperline-route: cannot write receipt: ${e}`, "error");
    }
    if (lastFailed && event?.willRetry !== false) return;
    write({ kind: "receipt", receipt }, ctx);
    ctx?.ui?.notify?.(receipt.summary, "info");
  });

  pi.registerCommand("route", {
    description: "copperline-route: /route [n] explains the last decisions; /route off|on; /route policy; /route cache; /route receipt",
    handler: async (args: string, ctx: any) => {
      const a = String(args ?? "").trim();
      if (a === "off" || a === "on") {
        off = a === "off";
        write({ kind: "route_toggle", route_off: off, pinned_model: off ? policy.pinned_model_when_off : null }, ctx);
        ctx.ui.notify(off ? `Routing is OFF. Every call now goes to ${policy.pinned_model_when_off} (configuration A). /route on to resume.` : "Routing is ON again.", "info");
        return;
      }
      if (a === "policy") {
        ctx.ui.notify(`policy ${policy.policy_version}: strong ${policy.tiers.strong}, cheap ${policy.tiers.cheap}; start ${policy.default_tier}; floors ${policy.floors.map((f) => `${f.path_globs.join("|")} >= ${f.min_tier}`).join("; ")}; step up on ${policy.step_up.min_signals}+ signals; step down after ${policy.step_down.calm_calls} calm calls if it pays; ceiling $${policy.cost_ceiling_usd_per_task}/task; latency target ${policy.latency_target_ms_per_call} ms/call`, "info");
        return;
      }
      if (a === "cache") {
        const lines = Object.entries(ledger).map(([k, s]) => `${k}: ${s.calls} calls, ${s.hits} with cached input, last cached ${s.lastCached}, evidence ${cacheEvidence(ledger, k)}`);
        ctx.ui.notify(lines.length ? lines.join(" | ") : "No successful calls since the start or the last compaction.", "info");
        return;
      }
      if (a === "receipt") {
        ctx.ui.notify(buildReceipt(policy, rows, { engine: engine.name, routeOff: off, routerOverheadUsd, switches: state.switches }).summary, "info");
        return;
      }
      const n = Math.max(1, Math.min(10, Number(a) || 3));
      const ds = recent.filter((r) => r.kind === "decision").slice(-n);
      if (!ds.length) {
        ctx.ui.notify(off ? `Routing is off: every call goes to ${policy.pinned_model_when_off}.` : "No routed call yet.", "info");
        return;
      }
      ctx.ui.notify(ds.map(explain).join("\n"), "info");
    },
  });

  pi.registerTool(subtaskTool(() => policy, () => subtaskDir, (r: Record<string, unknown>) => write(r), (row) => rows.push(row), () => state.stepUpBlocked));
}

/** One decision in plain words, for /route. */
export function explain(r: any): string {
  const verb = r.action === "switch" ? `switched from ${r.from_model} to ${r.served_model}` : r.action === "first" ? `started on ${r.served_model}` : `stayed on ${r.served_model}`;
  const why = (r.steps ?? []).at(-1) ?? r.rule_fired;
  const o = r.estimate ?? r.estimate_other_tier;
  const est = o ? ` Estimate over ${o.horizon} calls: staying on ${o.from ?? r.from_model} $${o.stay_usd}, switching to ${o.to ?? r.estimate_target ?? "the other tier"} $${o.switch_usd}.` : "";
  const lost = r.switch_loses?.length ? ` Lost: ${r.switch_loses.join("; ")}.` : "";
  const u = r.usage ? ` Provider reported ${r.usage.cache_read} cached + ${r.usage.input_uncached} uncached input, ${r.usage.output} output.` : "";
  return `Call ${r.call_index}: ${verb} because ${why}.${est}${lost}${u}`;
}

// ---------------------------------------------------------------- sub-task tool
// Adapted from Pi 1.8.0's examples/extensions/subagent/index.ts (spawn `pi --mode json -p
// --no-session`, read message_end events, sum their usage). Our parts: the written-spec format, the
// policy-chosen model, returning usage on the tool result so Pi and Harbor count it, and the trace.

export function buildSpec(p: { goal: string; files?: string[]; constraints?: string; acceptance?: string }, maxChars: number): string {
  const spec = [
    "You are working on a sub-task of a larger coding task. You do not see the larger conversation; this spec is all the context you get.",
    `GOAL\n${p.goal}`,
    p.files?.length ? `FILES\n${p.files.map((f) => `- ${f}`).join("\n")}` : "",
    p.constraints ? `CONSTRAINTS\n${p.constraints}` : "",
    p.acceptance ? `DONE WHEN\n${p.acceptance}` : "",
    "When finished, reply with a short report: what you changed (files), what you checked, and anything left undone.",
  ].filter(Boolean).join("\n\n");
  return spec.slice(0, maxChars);
}

function subtaskTool(getPolicy: () => Policy, getDir: () => string, write: (r: Record<string, unknown>) => void, onUsage: (row: CallRow) => void, getBlocked: () => boolean) {
  return {
    name: "route_subtask",
    label: "Routed sub-task",
    description:
      "Hand a self-contained piece of work (e.g. diagnose and fix a failing test, write a focused test, find every use of a symbol) to a fresh agent. The routing policy picks its model: the cheap model normally, the strong model when this session is struggling. It does not see this conversation: give it a complete written spec. It shares the working directory, so its edits are real.",
    promptSnippet: "route_subtask: delegate a self-contained piece of work, with a written spec, to a fresh agent",
    promptGuidelines: [
      "If a fix has failed twice, or the same test keeps failing, write a precise spec of the problem (goal, files, what you tried, the failing command) and hand it to route_subtask: it may run on a stronger model, and its edits land in the same working directory.",
    ],
    parameters: {
      type: "object",
      properties: {
        goal: { type: "string", description: "What to do, stated completely" },
        files: { type: "array", items: { type: "string" }, description: "Files it should read or change" },
        constraints: { type: "string", description: "What it must not do" },
        acceptance: { type: "string", description: "How it knows it is done (e.g. a command that must pass)" },
      },
      required: ["goal"],
    },
    async execute(toolCallId: string, params: any, signal: AbortSignal | undefined, _onUpdate: any, ctx: any) {
      const policy = getPolicy();
      const tier = getBlocked() ? policy.subtasks.tier_when_step_up_blocked : policy.subtasks.tier;
      const modelKey = policy.tiers[tier];
      const { provider, id } = splitModelKey(modelKey);
      const spec = buildSpec(params, policy.subtasks.max_spec_chars);
      const t0 = Date.now();
      const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
      let finalText = "";
      let turns = 0;
      let lastError: string | null = null;
      const transcript: string[] = [];
      const code: number = await new Promise((resolveP) => {
        // PI_SUBTASK_EXTENSIONS: harness extensions the parent was given (e.g. the Gemini pacer in Harbor runs).
        const extra = (process.env.PI_SUBTASK_EXTENSIONS ?? "").split(":").filter(Boolean).flatMap((e) => ["--extension", e]);
        const child = spawn("pi", ["--mode", "json", "-p", "--no-session", "--provider", provider, "--model", id, "--thinking", policy.effort[tier], ...extra], {
          cwd: ctx?.cwd ?? process.cwd(),
          env: { ...process.env, ROUTE: "off" },
          stdio: ["pipe", "pipe", "pipe"],
        });
        const timer = setTimeout(() => child.kill("SIGTERM"), policy.subtasks.timeout_s * 1000);
        signal?.addEventListener("abort", () => child.kill("SIGTERM"));
        let buf = "";
        child.stdout.on("data", (chunk: Buffer) => {
          buf += chunk.toString();
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            transcript.push(line);
            try {
              const e = JSON.parse(line);
              if (e.type === "message_end" && e.message?.role === "assistant") {
                const u = e.message.usage ?? {};
                turns += 1;
                usage.input += u.input ?? 0;
                usage.output += u.output ?? 0;
                usage.cacheRead += u.cacheRead ?? 0;
                usage.cacheWrite += u.cacheWrite ?? 0;
                usage.totalTokens += u.totalTokens ?? 0;
                const t = textOf(e.message.content);
                if (t) finalText = t;
                if (e.message.errorMessage) lastError = String(e.message.errorMessage);
              }
            } catch {
              /* non-JSON line */
            }
          }
        });
        child.stdin.end(spec);
        child.on("close", (c: number | null) => {
          clearTimeout(timer);
          resolveP(c ?? 1);
        });
      });
      const price = priceUsage(policy.models[modelKey], usage);
      // usage.cost stays 0, as Pi's catalog prices the free NIM endpoint: reference prices are applied
      // to token counts in the records and RESULTS, the same way for every configuration.
      onUsage({ model: modelKey, usage, failed: code !== 0, duration_ms: Date.now() - t0, switched: false, routed: false, subtask: true });
      let transcriptFile: string | null = null;
      try {
        mkdirSync(getDir(), { recursive: true });
        transcriptFile = join(getDir(), `${toolCallId}.jsonl`);
        writeFileSync(transcriptFile, transcript.join("\n") + "\n");
      } catch {
        transcriptFile = null;
      }
      write({ kind: "subtask", tool_call_id: toolCallId, model: modelKey, tier, tier_reason: tier === policy.subtasks.tier ? "policy subtasks.tier" : "a step-up was refused by the thought-signature rule", spec, spec_chars: spec.length, context: "written spec only; fresh session, cold cache", exit_code: code, turns, usage, reference_cost_usd: price, duration_ms: Date.now() - t0, error: lastError, transcript: transcriptFile });
      const ok = code === 0 && !!finalText;
      return {
        content: [{ type: "text", text: ok ? finalText.slice(0, 8000) : `Sub-task failed (exit ${code}${lastError ? `: ${lastError.slice(0, 200)}` : ""}). ${finalText.slice(0, 2000)}` }],
        details: { model: modelKey, turns, spec_chars: spec.length },
        usage,
        isError: !ok,
      };
    },
  };
}
