# Design: copperline-route (Pi 1.8.0 plugin)

## Shape

```
Pi agent loop ──► copperline/auto (virtual model) .route(request)    ← before EVERY LLM call
                    features.ts   signals read from request.messages
                    engine.ts     advice {tier, effort, confidence}    (rules | signals | classifier)
                    router.ts     policy rules in fixed order, floors after the engine
                    estimator.ts  stay vs switch over 3 calls          (priced before any switch)
                  ◄── {physical model, thinking level}
message_end ─────► decision record + the usage the provider reported  → route-decisions.jsonl
agent_end ───────► receipt                                            → route-receipt.json
route_subtask ───► fresh `pi -p --no-session` with a written spec     ← second routing level
```

## Engines and their shared interface

`RoutingEngine.advise(features, io) → Promise<{engine, tier, effort, confidence, reason, detail, usage}>`
(`plugin/src/engine.ts`). The engine is selected with `ROUTE_ENGINE`, and its settings come from
`plugin/engines/<name>.json`. Swapping engines never changes the policy file. All three engines
receive the same `SessionFeatures`.

- **signals** (no LLM). A hand-set logistic score over five session features: failed commands
  among the last 3, the latest test run failed, edits to the most-edited file, calls since the last
  successful edit, and prompt size. It abstains on call 0 (confidence 0), so the policy default
  applies there.
- **rules** (no LLM). Keywords in the task text.
- **classifier** (LLM). A hosted decision model, called through Pi's
  `ctx.modelRegistry.classify()` with a typed two-choice question over the task and the session
  features. The default model is Cloudflare's Clef. Jev, the model we planned to use, gets HTTP 402
  on a free Cloudflare account (runs/observations/20261211T155644Z-decision-model-probe). The engine
  re-asks the model every 5 calls, or sooner when the active signals change. A failure or timeout
  (8 s) gives confidence 0, so the policy default applies. Its own token usage is recorded and
  priced as router overhead.

An engine's answer is advice. `router.ts` applies the policy rules in the order listed in POLICY.md,
and floors come after the engine. The task text is read only for paths and keywords; nothing in it
can lower a floor.

## Two levels of routing, and what each gets

| Level | Where | Context the work receives | What it costs |
|---|---|---|---|
| Per LLM call | `route()` of `copperline/auto` | Pi's full context, untouched. The plugin never edits the request (`before_provider_request` is read-only) | A switch makes the next call pay the whole prefix uncached on the new model (cold cache), and the old model's thinking is dropped |
| Sub-task | `route_subtask` tool | Only a written spec (goal, files, constraints, done-when), in a fresh `pi -p --no-session` in the same working directory | A cold start, but only for the spec, which is a few hundred tokens instead of the whole history. Usage goes back on the tool result, so Pi and Harbor count it |

**What goes into a sub-task spec, and why** (`buildSpec` in `plugin/extension/copperline-route.ts`).
The sub-task starts in a fresh process with no history, so the spec has to carry everything the
parent learned that the child needs:

- **GOAL**, stated completely: the child cannot ask "which test?" or look back at the conversation.
- **FILES** to read or change: saves the child re-discovering the codebase, which on a cheap model
  is most of the cost and most of the risk of editing the wrong file.
- **CONSTRAINTS**, what it must not do (e.g. edit the tests): the parent's knowledge of the task
  rules does not travel any other way.
- **DONE WHEN**, a check such as a command that must pass: without it the child cannot tell when to
  stop, and the parent cannot judge its report.
- A first line telling the child that the spec is all the context it gets, and a last line asking for
  a short report (files changed, what was checked, what is left), which comes back as the tool result.

The spec is capped at `subtasks.max_spec_chars` (6000) so a sub-task stays cheap. The tool's prompt
guideline asks the parent to include what it already tried and the failing command. No held-out run
called `route_subtask` (KNOWN_GAPS.md gap 26).

## Switch-cost model (`plugin/src/estimator.ts`)

The router prices H = 3 calls both ways before any switch:

- **stay**: the first call reads the prefix from cache if the cache is warm, else pays it uncached
  (times the cache-write multiple). The prefix is all input tokens of the last successful response
  plus its output. "Warm" requires three things: the time since the last call is at most the model's
  cache lifetime, the prefix is at least the model's minimum cacheable size, and the provider has
  not shown "never caches" (2 or more cacheable calls with 0 cached tokens; see
  `records.ts:cacheEvidence`). Later calls read from cache if the model caches.
- **switch**: the first call pays the whole prefix uncached on the target (cold), times the
  target's cache-write multiple. Later calls read from cache if the target caches.
- Each call adds the new input since the last response (characters / 4) and the last output size,
  at each model's prices.

The step-down rule switches only if `switch < stay` by at least $0.0005. Forced switches (floor,
two-signal step-up, failover, context guard) are still priced and logged. Each decision record also
holds the cached and uncached tokens the provider then reported, which checks the estimate.

### Break-even, with the policy's prices

Prices per Mtok from `plugin/policy/route-policy.json`: Step 5 (strong) $1.00 in / $0.10 cached /
$2.70 out; Lightning (cheap) $0.10 in / $0.02 cached / $0.25 out; both write multiple 1.0 (NIM
charges no cache-write premium). P is the prefix in tokens, with 500 new input and 400 output
tokens per call, the shapes the estimator uses. Cost for H = 3 calls, in millionths of a dollar:

- **Step-down, Step 5 warm -> Lightning cold.** Stay = 3 x (0.10 P + 500 + 1080) = 0.30 P + 4740.
  Switch = 0.10 P (cold) + 2 x 0.02 P + 3 x (50 + 100) = 0.14 P + 450. Lightning's cold input price
  equals Step 5's cache-read price, so re-sending the prefix costs the same as reading it, and the
  output price makes the switch cheaper from the first call at any P. At P = 50k: stay $0.0197,
  switch $0.0075. Break-even is under one call.
- **Step-down when Step 5's cache is cold** (idle past 300 s, or a compaction): stay =
  1.0 P + 2 x 0.10 P + 4740 = 1.20 P + 4740, so the switch saves 1.06 P + 4290: $0.057 at P = 50k.
  This is why a cold cache favours switching.
- **Step-up, Lightning warm -> Step 5 cold.** Stay = 0.06 P + 450; switch = 1.20 P + 4740. A
  step-up never pays on price: it costs 1.14 P + 4290 extra, $0.061 at P = 50k. The router does it
  only on signals of struggle or a floor, and logs the price. Measured against reported usage in
  `RESULTS.md` ("Switch estimates against reported usage").

## What each switch loses (named in every record's `switch_loses`)

1. **The prompt cache** on the old model. The record gives the tokens it read from cache on the last
   call.
2. **A cold start** on the new model: the whole prefix is paid uncached once.
3. **Thinking blocks.** Pi 1.8.0 sends another model's thinking as plain text, or drops it.
4. **Provider format**, named only when the provider changes. Gemini's generateContent and NIM's
   OpenAI-style chat completions serialise tools and reasoning differently. Pi also drops a foreign
   tool call's thought signature (`pi-ai/dist/api/google-shared.js`), and Gemini 3.8 Flash then
   **rejects the turn with HTTP 400**
   (runs/observations/20261211T154831Z-midturn-switch-probe). So the router refuses any switch to a
   `google` model once another model has made tool calls in the task (`no_switch:thought_signature`),
   and a refused step-up goes to a strong-tier sub-task. The current pool, Step 5 preview and
   Nemotron 3.5 Lightning, is all on NIM. It switches in both directions mid-turn without error
   (runs/observations/20261211T193000Z-nim-strong-model-and-switch-probe), so this loss and this
   rule do not apply to it.

**Observed, not modelled.** Step 5's first call after a switch read 1408 cached tokens. NIM seems to
keep a shared prefix (system prompt and tools) warm across sessions on one key. The estimator still
prices a switch as fully cold, which overstates its cost.

## Compaction

Pi's compaction replaces the history with a summary, so every provider's cached prefix is gone.
On `session_compact` the plugin clears its cache ledger for all models and writes a `compact` record
(`cache_reset: true`, cached tokens lost per model), and sets `coldReason = "compaction"`, which
`estimate()` in `plugin/src/estimator.ts` takes as its last argument: staying is then priced cold
(whole prefix at the input price times the write multiple) even when the last call was seconds ago,
so a switch costs nothing extra and the cheaper model wins on price. The flag clears on the next
successful call. Every estimate records `cold_reason`: `compaction`, `idle_gap` (time since the last
call is past the model's `cache_ttl_s`), `no_previous_call`, `not_cacheable`, or null when warm.
A sub-task always starts cold: it runs in a fresh Pi process with only its spec, on the sub-task
tier, so there is no warm cache to keep. (Before this fix on 12 Dec, the compaction reset cleared
the ledger but the estimate still judged warmth from the time gap alone; none of the held-out runs
compacted, so no reported figure changes.)
The summary call itself is a `direct` request: the router does not route it, so it stays on the
session's current model.

## Does a model change take effect at the next LLM call?

Yes. We tested it two ways in Pi 1.8.0:

- `pi.setModel()` from `turn_end` in the middle of a run: the very next call was served by the new
  model (runs/observations/20261211T161130Z-midrun-setmodel).
- A virtual model's `route()` choosing a different model at call 2: call 2 was served by it
  (switch probe above).

The plugin uses `route()`, so each call's model is decided just before that call. Requirement 9 asks
to show in a trace that the plugin was loaded in a Harbor run: each Best run's
`agent/route-decisions.jsonl` starts with a `plugin_loaded` record (`harbor: true`).

## Platform

Pi 1.8.0 (`@earendil-works/pi-coding-agent`). Harbor 0.28.0, with agent adapter
`harbor_agent/copperline_pi.py` (Harbor's own `Pi` agent class, an install from a local bundle of
the same Pi, plus `--extension` for Best). Podman 5.8 on the host (`harbor run -e podman`).
