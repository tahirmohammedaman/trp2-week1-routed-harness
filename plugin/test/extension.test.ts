// The v1 extension driven by a fake Pi 1.8.0: the virtual model's route() is called before each
// request, message_end after it, as in our live run (runs/observations/20261211T154831Z-midturn-switch-probe/live-copperline-auto).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "route-test-"));
process.env.ROUTE_RECORDS = join(dir, "records.jsonl");
process.env.ROUTE_RECEIPT = join(dir, "receipt.json");
process.env.ROUTE_ENGINE = "signals";
delete process.env.ROUTE;
const { default: extension, explain, buildSpec } = await import("../extension/copperline-route.ts");
const policy = JSON.parse(readFileSync(new URL("../policy/route-policy.json", import.meta.url), "utf8"));
const G = policy.tiers.strong;
const N = policy.tiers.cheap;

const M = (key: string) => {
  const i = key.indexOf("/");
  return { provider: key.slice(0, i), id: key.slice(i + 1), contextWindow: 128000 };
};

function fakePi() {
  const handlers: Record<string, Function[]> = {};
  const commands: Record<string, any> = {};
  const notes: string[] = [];
  let vm: any = null;
  const ctx: any = { cwd: dir, modelRegistry: { find: (p: string, id: string) => M(`${p}/${id}`) }, ui: { notify: (m: string) => notes.push(m) } };
  const pi = {
    on: (e: string, h: Function) => ((handlers[e] ??= []).push(h)),
    registerCommand: (n: string, c: any) => (commands[n] = c),
    registerTool: () => {},
    registerVirtualModel: (v: any) => (vm = v),
  };
  const emit = async (e: string, ev: any) => {
    for (const h of handlers[e] ?? []) await h(ev, ctx);
  };
  return { pi, ctx, emit, commands, notes, route: (req: any) => vm.route(req, ctx), vm: () => vm };
}

const records = () => readFileSync(process.env.ROUTE_RECORDS!, "utf8").trim().split("\n").map((l) => JSON.parse(l));
let tc = 0;
const assistant = (key: string, usage: any, tools = 1, stopReason = "toolUse", errorMessage?: string) => {
  const { provider, id } = M(key);
  return { role: "assistant", provider, model: id, usage, stopReason, errorMessage, durationMs: 1200, content: Array.from({ length: tools }, () => ({ type: "toolCall", id: `c${++tc}`, name: "read", arguments: { path: "src/a.py" } })) };
};

test("plugin_loaded record, per-call decisions joined with usage, compaction resets the cache, receipt at the end", async () => {
  const { pi, emit, route, vm, commands, notes } = fakePi();
  extension(pi);
  assert.equal(`${vm().provider}/${vm().id}`, "copperline/auto");
  assert.equal(records()[0].kind, "plugin_loaded");

  const messages: any[] = [{ role: "user", content: "Fix the bug in src/a.py" }];
  // call 0: no previous model; the signals engine abstains -> policy default (strong)
  const r0 = await route({ reason: "user", messages, thinkingLevel: "medium" });
  assert.equal(`${r0.model.provider}/${r0.model.id}`, G);
  assert.equal(r0.thinkingLevel, "medium");
  const a0 = assistant(G, { input: 3000, cacheRead: 0, cacheWrite: 0, output: 200 });
  await emit("message_end", { message: a0 });
  messages.push(a0, { role: "toolResult", toolCallId: a0.content[0].id, toolName: "read", isError: false, content: [{ type: "text", text: "..." }] });

  // calls 1..5 calm on Gemini, then the step-down is due and pays
  let last: any = r0;
  for (let i = 1; i <= 6; i++) {
    last = await route({ reason: "continuation", messages, previous: { model: last.model }, thinkingLevel: "medium" });
    const a = assistant(`${last.model.provider}/${last.model.id}`, { input: 500, cacheRead: 3000 + 500 * i, cacheWrite: 0, output: 300 });
    const tool = i === 1 ? "edit" : "read"; // the strong model makes the first change at call 1
    a.content[0].name = tool;
    await emit("message_end", { message: a });
    messages.push(a, { role: "toolResult", toolCallId: a.content[0].id, toolName: tool, isError: false, content: [{ type: "text", text: "..." }] });
  }
  const ds = records().filter((r) => r.kind === "decision");
  assert.equal(ds.length, 7);
  const sw = ds.find((d) => d.action === "switch");
  assert.ok(sw, "a step-down happened");
  assert.equal(sw.rule_fired, "step_down");
  assert.ok(sw.estimate && sw.estimate.switch_usd < sw.estimate.stay_usd);
  assert.ok(sw.switch_loses.length >= 2);
  assert.equal(sw.served_model, N);
  assert.equal(typeof sw.usage.cache_read, "number");
  assert.ok(sw.engine_input && sw.engine_output && sw.reference_cost_usd);
  const stays = ds.filter((d) => d.action === "stay");
  assert.ok(stays.length > 0 && stays.every((d) => d.estimate_other_tier && typeof d.estimate_other_tier.stay_usd === "number" && typeof d.estimate_other_tier.switch_usd === "number"), "every stay records stay and switch estimates");
  assert.equal(sw.estimate_other_tier.to, N);

  // after the step-down, two struggle signals: step-up in the main loop (rc.5 pool switches both ways)
  for (let k = 0; k < 3; k++) {
    last = await route({ reason: "continuation", messages, previous: { model: last.model }, thinkingLevel: "medium" });
    const a = { ...assistant(`${last.model.provider}/${last.model.id}`, { input: 800, cacheRead: 0, output: 100 }), content: [{ type: "toolCall", id: `f${k}`, name: "bash", arguments: { command: "pytest -x" } }] };
    await emit("message_end", { message: a });
    messages.push(a, { role: "toolResult", toolCallId: `f${k}`, toolName: "bash", isError: true, content: [{ type: "text", text: "1 failed" }] });
  }
  last = await route({ reason: "continuation", messages, previous: { model: last.model }, thinkingLevel: "medium" });
  await emit("message_end", { message: assistant(`${last.model.provider}/${last.model.id}`, { input: 900, cacheRead: 0, output: 100 }) });
  const after = records().filter((r) => r.kind === "decision" && r.call_index > sw.call_index);
  const up = after.find((r) => r.action === "switch");
  assert.ok(up, "struggle signals step the task back up");
  assert.match(up.rule_fired, /^(step_up|engine_up)$/);
  assert.equal(up.served_model, G);
  assert.equal(up.step_up_blocked, false);

  // compaction resets the ledger
  await emit("session_compact", { reason: "threshold", compactionEntry: { tokensBefore: 90000, tokensAfter: 8000 } });
  const c = records().find((r) => r.kind === "compact");
  assert.equal(c.cache_reset, true);
  await commands.route.handler("cache", { ui: { notify: (m: string) => notes.push(m) } });
  assert.match(notes.at(-1)!, /No successful calls since/);

  // /route explains in plain words
  await commands.route.handler("2", { ui: { notify: (m: string) => notes.push(m) } });
  assert.match(notes.at(-1)!, /^Call \d+: stayed on/m);
  assert.match(explain(sw), /switched from .* to .* because step_down/);

  await emit("agent_end", { willRetry: false });
  assert.ok(existsSync(process.env.ROUTE_RECEIPT!));
  const receipt = JSON.parse(readFileSync(process.env.ROUTE_RECEIPT!, "utf8"));
  assert.equal(receipt.calls, 11);
  assert.equal(receipt.switches, 2);
  assert.equal(receipt.estimate_pinned_to_A.label, "ESTIMATE");
});

test("kill switch: /route off pins configuration A's model for every call, and /route on resumes", async () => {
  const { pi, route, commands, notes } = fakePi();
  extension(pi);
  await commands.route.handler("off", { ui: { notify: (m: string) => notes.push(m) } });
  assert.match(notes.at(-1)!, /Routing is OFF/);
  const r = await route({ reason: "user", messages: [{ role: "user", content: "rename a variable, trivial" }], thinkingLevel: "medium" });
  assert.equal(`${r.model.provider}/${r.model.id}`, policy.pinned_model_when_off);
  const off = records().filter((x) => x.kind === "route_toggle").at(-1);
  assert.equal(off.route_off, true);
  await commands.route.handler("on", { ui: { notify: (m: string) => notes.push(m) } });
  assert.match(notes.at(-1)!, /ON again/);
});

test("retries stay on the strong model until Pi's last retry, which fails over to the other tier", async () => {
  const { pi, emit, route } = fakePi();
  extension(pi);
  const messages: any[] = [{ role: "user", content: "task" }];
  const err = "503 This model is currently experiencing high demand";
  let r: any = await route({ reason: "user", messages, thinkingLevel: "medium" });
  for (let k = 1; k <= 2; k++) {
    await emit("message_end", { message: assistant(G, { input: 0, cacheRead: 0, output: 0 }, 0, "error", err) });
    r = await route({ reason: "retry", messages, failed: { model: r.model, message: { stopReason: "error", errorMessage: err } }, thinkingLevel: "medium" });
    assert.equal(`${r.model.provider}/${r.model.id}`, G, `retry ${k} stays on the strong model`);
  }
  await emit("message_end", { message: assistant(G, { input: 0, cacheRead: 0, output: 0 }, 0, "error", err) });
  const r1 = await route({ reason: "retry", messages, failed: { model: r.model, message: { stopReason: "error", errorMessage: err } }, thinkingLevel: "medium" });
  assert.equal(`${r1.model.provider}/${r1.model.id}`, N);
  await emit("message_end", { message: assistant(N, { input: 1000, cacheRead: 0, output: 50 }) });
  const d = records().filter((x) => x.kind === "decision").at(-1);
  assert.equal(d.rule_fired, "failover");
});

test("sub-task spec: carries goal, files, constraints and done-when, says it is all the context, and is capped", () => {
  const spec = buildSpec({ goal: "Make test_x pass", files: ["src/a.py"], constraints: "Do not edit tests", acceptance: "pytest tests/test_x.py passes" }, 6000);
  for (const part of ["GOAL\nMake test_x pass", "FILES\n- src/a.py", "CONSTRAINTS\nDo not edit tests", "DONE WHEN\npytest tests/test_x.py passes", "this spec is all the context you get"]) {
    assert.ok(spec.includes(part), part);
  }
  assert.ok(!buildSpec({ goal: "g" }, 6000).includes("FILES"));
  assert.equal(buildSpec({ goal: "x".repeat(10000) }, 6000).length, 6000);
});
