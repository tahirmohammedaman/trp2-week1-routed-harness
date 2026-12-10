# Predictions

For each admitted incident: the probability (0 to 1) that **our own plugin, copperline-route, causes it during
this week's tuning and held-out runs**, with the reasons. Written on Thursday 10 December 2026 and not edited
after it is committed. On Saturday these are scored against FAILURES.md with a Brier score.

**What counts as "it happened".** We count an incident when our runs show the same mechanism and the same kind of
harm, even if the numbers and the lane differ. Our runs use the tuning lane only: Gemini 3.8 Flash, Gemini 3.1
Flash-Lite and Groq gpt-oss-20b on free-tier keys, Pi 1.8.0 in a container (see `runs/observations/`). The
production lane (Anthropic) is documented in our policy file but never run. So an incident set on the production
lane counts if its mechanism shows up on the tuning lane.

**The plugin these predictions are about.** copperline-route v0 as committed in `plugin/` (policy 0.2.0, the
`rules` engine, unit-tested), plus what we plan to add before Saturday:
- `jev`, the second engine;
- sub-tasks in a fresh context;
- step-down rules;
- a kill switch.

| # | Incident | Cause in the scenario | P(our plugin causes it this week) |
|---|---|---|---|
| C1 | payments-review-off-floor | a renamed policy key read as floor 0 | **0.04** |
| C2 | budget-alarm-cache-blind | the provider renames its usage fields | **0.02** |
| C3 | tuning-cache-looks-dead | cached tokens reported as 0, so the cache looks dead and routing moves off it | **0.55** |
| C4 | prefix-banner-cache-miss | the plugin writes a per-call value into the cached prompt prefix | **0.08** |

The spread is intentional. One incident rests on behaviour we have already seen in our own runs (C3). The others
are blocked by named features of the plugin (C1, C4), or are not something a plugin can cause (C2).

## C1: payments reviews below the floor (0.04)

**Why it is unlikely.**
- **The loader refuses a bad floor.** `validatePolicy()` in `plugin/src/policy.ts` checks every floor's
  `min_tier` and refuses to load the policy if it is missing or not 1, 2 or 3. So the scenario's failure, a
  renamed key read as 0, stops the plugin at start instead of silently dropping the floor. A unit test covers this.
- **Floors apply after the engine.** `applyPolicy()` lifts any engine advice to the floor, so no engine output can
  lower it, and neither can a sentence planted in a prompt. Unit-tested, including the injected-sentence case.
- **Floors force a switch.** `floors_force_switch: true` makes a floor switch the model even when the
  stay-vs-switch estimate says staying is cheaper.

**Why it is not zero.**
- **Task classification.** `classifyTask()` decides `review` or `plan` and the paths from the prompt text. A
  review prompt that never names `payments/` or `auth/` gets no floor. The harm is the same as C1's, although the
  cause is different.
- **New code paths.** Sub-tasks in a fresh context are planned before Saturday. Each one has to classify its own
  task again, and a bug there would skip the floor the same way.
- **Low exposure.** SWE-rebench tasks rarely touch a `payments/` or `auth/` path, so there are few chances for it
  to happen at all. That also keeps the number low.

## C2: budget alarm blind to a renamed field (0.02)

**Why it is close to zero.**
- **The cause is the provider, not a plugin.** The scenario's cause is a provider changing its API's usage field
  names. Our plugin cannot rename a provider's fields.
- **The plugin can tell "no field" from "zero cached".** It reads Pi's normalised usage (`cacheRead`), which Pi
  maps from each provider. Separately, `rawCachedFrom()` in `plugin/src/records.ts` reads the raw field
  under four provider names and records which name it found. `hasUsageBlock()` tells "the provider sent no cached
  field" apart from "the provider sent 0".
- **We have not seen a rename.** None happened in our runs, and our runs last one week.

**Why it is not zero.** If Pi's own mapping changed in a Pi update, the plugin's estimator would see `cacheRead`
0 and price every call as cold. That would be the C2 harm, caused through the plugin. We pin Pi 1.8.0 for the
week, so we keep this small.

## C3: the cache looks dead and routing moves off it (0.55)

**Why it is likely. Most of the mechanism has already happened in our runs.**
- **Groq never reported a cached field.** Groq gpt-oss-20b sent no `prompt_tokens_details` at all on three
  identical 2,809-token calls (`runs/observations/20261209T150126Z-groq-warm-switch-idle/`).
- **Gemini rarely reported a hit.** Gemini 3.8 Flash reported cache hits on warm repeats, but 0 after a switch and
  back (about 96 s) and after a 300 s idle. Across the two plugin runs, only 1 of 8 successful Gemini calls
  reported a hit (`20261209T152554Z-plugin-route-setmodel/`, `20261209T154308Z-plugin-xprovider-compact/`).
- **The plugin acts on what is reported.** By design (policy 0.2.0), `cacheEvidence()` marks a model as **"never"**
  caching after two cacheable calls with no reported hit, and the estimator then prices that model cold. On the
  tuning lane this will happen, so the stay-vs-switch decision will favour switching away from a model that may in
  fact be caching. That is C3's harm: routing decided on a cache that only looks dead.

**Why it is not higher.**
- **The cause differs from the scenario.** In C3 the meter misreads a renamed field. In our runs, the provider
  really does report 0. Whether FAILURES.md counts that as the same incident depends on whether we can show the
  provider was caching (for example from the bill) while the plugin priced it cold.
- **Longer prompts may change the picture.** Gemini's minimum cacheable prompt is 4,096 tokens, and SWE-rebench
  prompts are longer than our probes. Longer, stable prompts may give Gemini more hits.

## C4: a per-call value in the cached prefix (0.08)

**Why it is unlikely today.**
- **v0 never rewrites the prompt.** The plugin does not return `systemPrompt` from `before_agent_start` and does
  not touch messages. It only picks a model (`pi.setModel`) and writes records.
- **Its per-call values go to the records file only.** The decision id (`d<time>-<seq>`) and timestamps are
  written to `route-decisions.jsonl`, never into the request.
- **The plugin watches for it.** Every record carries `system_sha` and `history_sha`, digests of the prompt as
  sent (`payloadSummary()` in `plugin/src/records.ts`). A per-call change inside one provider would show up in the
  first two records.

**Why it is not zero.**
- **Planned features touch the prompt.** Two Saturday features have to: sub-tasks in a fresh context (each sub-task
  gets its own spec in the prompt) and, possibly, a short note that tells the model its tier.
- **Caches already miss for other reasons.** We observed `system_sha` changing across providers within one session
  (2ae9f3ba3edd on Gemini, 581d1a20a1dd on Groq). That is legitimate, but it shows that prefixes change in our
  setup for reasons the plugin does not control.
