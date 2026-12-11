# Copperline routing policy

**Version 1.0.0** (frozen on 11 Dec, before the held-out Best runs) (the file: `plugin/policy/route-policy.json`). This page says the same thing in
plain words. When the two disagree, the file is what runs. Every rule below names the code that
applies it and the test that checks it.

## What the router is for

A coding agent makes many model calls per task. Most are routine: reading files, searching, small
edits. Some are hard: debugging a failing test, or a change that touches many places. The router
sends the routine calls to a cheap model and keeps the strong model for the hard ones. A floor
guarantees that some work always gets the strong model.

## Allowed models

| Tier | Model | Provider | Reference price per million tokens (input / cached input / output) |
|---|---|---|---|
| strong | Step 5 preview | StepFun, through NVIDIA NIM | $1.00 / $0.10 / $2.70 |
| cheap | Nemotron 3.5 Lightning (30B A3B) | NVIDIA, through NVIDIA NIM | $0.10 / $0.02 / $0.25 |

No other model can be chosen. The strong model costs 10 times as much per input token and 10.8
times as much per output token. We pay nothing, because both run on free tiers. Prices are reference
prices, with their sources and check dates in the policy file. Configuration A pins the strong model
and configuration B pins the cheap one.

Until version rc.4 the strong model was Google's Gemini 3.8 Flash. Its free tier allows 20 requests
per day per project, and one task needs 30 to 80 (observed 11 Dec; see
runs/observations/20261211T193000Z-nim-strong-model-and-switch-probe). Step 5 replaced it.

**Effort.** Both tiers run at Pi's default thinking level, `medium`, the same as A and B. The router
never changes effort during a task, because a different thinking level changes the request and
would cost like a switch.

## The rules, in the order they are applied

The engine gives advice first: a tier, an effort and a confidence. Then these rules run in order. A
later rule can overrule an earlier one. Code: `plugin/src/router.ts`, function `decide`.

1. **Off switch.** When routing is off, every call goes to the strong model. Nothing else runs; this
   is configuration A. Turn it off with `/route off` in Pi, or `ROUTE=off` in the environment.
   *Test:* `kill switch` (extension test), `router: cost ceiling, context guard, failover, kill switch`.
2. **First call.** The task starts on the engine's tier if the engine is at least 30% confident.
   Otherwise it starts on the **strong** tier. The strong model plans the work and the cheap model
   carries it out. *Test:* `router: first call follows the engine ...`.
3. **Step up.** On the cheap model, move to the strong model when **two or more** signs of struggle
   show at once:
   - 2 of the last 3 shell commands failed
   - the latest test run failed
   - the same file was edited 3 or more times
   - 8 calls in a row without a successful edit

   One sign alone is normal work. A step-up also happens when the engine asks for strong, but not
   within 3 calls of the last switch. *Test:* `router: step up needs two signals ...`.
4. **Step down.** On the strong model, move to the cheap model only after the strong model has made
   its **first successful edit** and then **4 calls in a row with no sign of struggle**, if the engine does not insist on strong and the last switch was at least 3 calls
   ago. Even then, the router steps down only when **the estimate says it pays**: it prices the next
   3 calls both ways (see "Every switch is priced" below). A warm cache can make staying cheaper.
   *Test:* `router: step down only after calm calls, spacing, and an estimate that pays`.
5. **Cost ceiling: $1.00 per task.** When the reference cost of a task reaches $1.00, every later
   call goes to the cheap model, unless a floor says otherwise. *Test:* `router: cost ceiling, ...`.
6. **Latency target: 60 seconds per call.** If the strong model's median time over its last 3 calls
   is above 60 s, the 4-calm-calls wait for a step-down is waived. The estimate must still pay.
   *Test:* `router: step down only after ...` (case `slow`).
7. **Context guard.** If the conversation no longer fits in 85% of the cheap model's context window,
   use the strong model, which has a 1M-token window. *Test:* `router: cost ceiling, context guard, ...`.
8. **Failover.** If a call fails with a rate limit or an overload (429, 503, "high demand",
   "quota", and so on), Pi retries it up to 3 times. The first two retries stay on the same model.
   On the last one, the router sends the call to the other tier's model, so the task does not end.
   *Tests:* `retries stay on the strong model until Pi's last retry ...`, `router: ... failover`.
9. **Floors: payments/ and auth/ always get the strong model.** If the task names, or the agent
   edits, any path containing `payments/` or `auth/`, the tier is at least strong. This runs after
   the engine and after every rule above. Nothing in the task text can lower it: the text is read for
   paths, never for instructions. *Tests:* `router: floors apply after the engine; injected task
   text cannot lower them`, `policy: a floor with a renamed or bad min_tier is rejected`.
10. **No switch to a model that cannot take back a turn.** Gemini 3.8 Flash rejects a request with
    another model's tool calls in it: it requires its own "thought signature" on every tool call of
    the turn (runs/observations/20261211T154831Z-midturn-switch-probe). So the router never switches
    to a `google` model once another model has made tool calls in the task. When a step-up is refused
    this way, `route_subtask` runs on the strong model instead. If the refusal leaves a task below its
    floor, the record says `FLOOR ... NOT MET`. **With the current pool this rule never fires.** Step
    5 and Lightning take back each other's turns in both directions (observed 11 Dec), so step-ups
    and floors are met in the main loop. The rule stays for any pool that includes Gemini.
    *Tests:* `router: Gemini cannot take back a turn ...`, `router: a refused switch that leaves a
    task under its floor is flagged`.

## When the router does not switch at all

- Within 3 calls of the last switch, unless a floor, a step-up on two signals, failover or the
  context guard forces it.
- When the estimate says staying costs less (step-down only).
- When the target is a Gemini model and another model already made tool calls in this task (rule
  10; it does not apply to the current pool).

## Every switch is priced before it happens

Before any switch, the router estimates the cost of the next 3 calls if it stays and if it
switches. The inputs are the size of the conversation so far, whether the current model's cache is
still warm (seconds since the last call against the cache lifetime, and whether the provider
actually reported cache hits) and the prices above, including the premium for writing a new cache.
The estimate is written in the decision record. After the call, the record also holds the cached
and uncached tokens the provider reported, so the estimate can be checked. Code:
`plugin/src/estimator.ts`. Design: DESIGN.md.

## Sub-tasks

The agent can hand a self-contained piece of work to `route_subtask`. It receives a written spec
(goal, files, constraints, when it is done) and none of the conversation. It runs as a fresh Pi on
the cheap model. If a step-up was refused (rule 10), it runs on the strong model instead. Harness
extensions, such as the request pacer in Harbor runs, are passed on to it. Its usage
is counted in the task's totals.

## Engines (advice only)

The engine is chosen with `ROUTE_ENGINE` and has its own settings in `plugin/engines/`. Swapping it
never touches this policy.

- `signals` (no LLM): a hand-set score over the session's signs of struggle. It abstains on the
  first call, where there is no evidence yet.
- `rules` (no LLM): keywords in the task text.
- `classifier` (LLM): Cloudflare's Clef decision model, asked "cheap or strong next?" about the task
  and the session.

## Changing this policy

Edit `plugin/policy/route-policy.json`, raise `policy_version`, add a changelog line, and update this
page. The plugin refuses to start with a policy that is missing a rule or has a malformed one.
Every decision record carries the policy version that made it.
