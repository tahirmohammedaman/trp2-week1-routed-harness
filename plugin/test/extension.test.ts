// The extension driven by a fake Pi: replays the event order we observed in Pi 1.8.0
// (runs/observations/20261209T152554Z-plugin-route-setmodel): a 503 attempt with zero
// usage, then Pi's automatic retry with real usage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "route-test-"));
process.env.ROUTE_RECORDS = join(dir, "records.jsonl");
const { default: extension } = await import("../extension/copperline-route.ts");

const M = (provider: string, id: string) => ({ provider, id });

function fakePi() {
  const handlers: Record<string, Function[]> = {};
  const commands: Record<string, any> = {};
  const notes: string[] = [];
  const ctx: any = {
    cwd: dir,
    model: M("google", "gemini-3.1-flash-lite"),
    modelRegistry: { find: (p: string, id: string) => (p === "nokey" ? undefined : M(p, id)) },
    ui: { notify: (m: string) => notes.push(m) },
  };
  const pi = {
    on: (e: string, h: Function) => ((handlers[e] ??= []).push(h)),
    registerCommand: (n: string, c: any) => (commands[n] = c),
    setModel: async (m: any) => {
      const prev = ctx.model;
      ctx.model = m;
      for (const h of handlers["model_select"] ?? []) await h({ model: m, previousModel: prev, source: "set" }, ctx);
      return true;
    },
  };
  const emit = async (e: string, ev: any) => {
    let r;
    for (const h of handlers[e] ?? []) r = await h(ev, ctx);
    return r;
  };
  return { pi, ctx, emit, commands, notes };
}

const assistant = (provider: string, model: string, usage: any, stopReason = "stop", errorMessage?: string) =>
  ({ message: { role: "assistant", provider, model, usage, stopReason, errorMessage } });

const records = () => readFileSync(process.env.ROUTE_RECORDS!, "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("floor switch, 503 then retry: one record per attempt; only the retry feeds the next estimate", async () => {
  const { pi, ctx, emit, commands, notes } = fakePi();
  extension(pi);

  // 1. summarize on flash-lite (tier 2): stay
  await emit("before_agent_start", { messageType: "user", prompt: "Summarize the retry rules." });
  await emit("before_provider_request", { payload: { systemInstruction: { parts: [{ text: "h" }] }, contents: [{ role: "user", parts: [{ text: "q" }] }] } });
  await emit("provider_stream_event", { data: { usageMetadata: { promptTokenCount: 7696 } } });
  await emit("message_end", assistant("google", "gemini-3.1-flash-lite", { input: 7696, cacheRead: 0, output: 7 }));
  await emit("agent_end", {});

  // 2. payments review: floor forces gemini-3.8-flash; first attempt 503, retry succeeds
  await emit("before_agent_start", { messageType: "user", prompt: "Review payments/refunds.py: which endpoints need idempotency keys?" });
  assert.equal(ctx.model.id, "gemini-3.8-flash", "setModel takes effect before the next provider call");
  await emit("before_provider_request", { payload: {} });
  await emit("message_end", assistant("google", "gemini-3.8-flash", { input: 0, cacheRead: 0, output: 0 }, "error", "503 high demand"));
  // Pi 1.8.0 order observed in runs/observations/20261209T154308Z-plugin-xprovider-compact:
  // agent_end {willRetry: true} -> auto_retry_start -> agent_start -> retry, with no new before_agent_start.
  await emit("agent_end", { willRetry: true });
  await emit("before_provider_request", { payload: {} });
  await emit("provider_stream_event", { data: { usageMetadata: { promptTokenCount: 7720 } } });
  await emit("message_end", assistant("google", "gemini-3.8-flash", { input: 7720, cacheRead: 0, output: 6 }));
  await emit("agent_end", {});

  // 3. a typo fix: engine says tier 1 (groq); the estimate must use the 7,720-token prefix, not the 503's zeros
  await emit("before_agent_start", { messageType: "user", prompt: "Fix a typo in docs/README.md." });
  await emit("agent_end", {});

  const recs = records();
  const calls = recs.filter((r) => r.kind === "call");
  assert.equal(calls.length, 3);
  const [c1, c2a, c2b] = calls;
  assert.equal(c1.action, "stay");
  assert.equal(c2a.decision_id, c2b.decision_id);
  assert.deepEqual([c2a.call_index, c2b.call_index], [1, 2]);
  assert.equal(c2a.used_for_estimates, false);
  assert.equal(c2b.used_for_estimates, true);
  assert.equal(c2b.rule_fired, "engine");           // engine already said tier 3 (review + idempotency)
  assert.equal(c2b.floor_id, "floor:review");       // the floor matched and was met
  assert.equal(c2b.served_matches_request, true);
  assert.equal(c1.provider_cached_field, "absent from provider usage");
  const sel = recs.filter((r) => r.kind === "model_select");
  assert.deepEqual(sel.map((s) => [s.from, s.to]), [["google/gemini-3.1-flash-lite", "google/gemini-3.8-flash"]]);

  // the third decision has no call record yet; read it through /route after a call
  await emit("before_agent_start", { messageType: "user", prompt: "Fix a typo in docs/README.md." });
  await emit("message_end", assistant(ctx.model.provider, ctx.model.id, { input: 7750, cacheRead: 0, output: 4 }));
  const c3 = records().filter((r) => r.kind === "call").at(-1);
  assert.ok(c3.estimate, "an estimate was made for the tier-1 move");
  assert.equal(c3.estimate.since_last_s !== null, true);
  // prefix 7,720 > 4,096: stay is cacheable; with 0 output tokens noise aside, the estimate is non-zero
  assert.ok(c3.estimate.stay_usd > 0.0005, `stay priced on the real prefix, got ${c3.estimate.stay_usd}`);

  await commands.route.handler("", ctx);
  await commands.route.handler("cache", ctx);
  assert.match(notes.at(-2)!, /rule/);
  assert.match(notes.at(-1)!, /google\/gemini-3.8-flash: \d+ calls/);
});

test("setModel without a usable model is recorded as a failed switch, never silent", async () => {
  const { pi, ctx, emit } = fakePi();
  extension(pi);
  ctx.modelRegistry.find = () => undefined; // e.g. no API key for the target provider
  await emit("before_agent_start", { messageType: "user", prompt: "Review auth/session.ts for a race." });
  await emit("message_end", assistant("google", "gemini-3.1-flash-lite", { input: 500, cacheRead: 0, output: 4 }));
  const r = records().filter((x) => x.kind === "call").at(-1);
  assert.equal(r.action, "switch");
  assert.equal(r.set_model_ok, false);
  assert.match(r.why, /setModel failed/);
  assert.equal(r.served_matches_request, true); // requested = current, since the switch failed
  assert.deepEqual(r.paths, ["auth/session.ts"]);
});
