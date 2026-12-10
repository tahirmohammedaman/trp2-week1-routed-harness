# Interview prep: Copperline, four incidents

For each incident:
- the chain from symptom to root cause;
- how to clear each decoy with evidence;
- why the unsafe move is tempting and why it's wrong;
- where the world simplifies reality;
- what it means for the router we build next.

Tags: **(O)** observed in our own Pi runs, **(D)** documented by a vendor or by Pi, **(F)** fictional, made up for the world.

The world in one breath:
- Copperline runs about 220 engineers' Pi 1.8.0 sessions plus CI review bots on Anthropic (production lane, about 40 calls a minute, 60k prompts with 54k cached).
- DevEx's Harbor runs SWE-rebench tuning sweeps on free-tier Gemini and Groq (tuning lane).
- Every Pi session loads `copperline-route`, our routing plugin:
  - a rules engine gives advice;
  - a policy applies floors after the engine (payments/ and auth/ review and plan stay at tier 3);
  - a stay-vs-switch estimate prices the cache;
  - it writes one JSONL record per provider call.

---

## C1: Payments reviews on the wrong model (plugin-caused, admitted)

**Symptom.** At 12:52 the CI review bot approved a payments PR and missed a refund retry with no idempotency key. Its
`/route` line says Sonnet 5.5, rule `default_tier`. The cost dashboard looks *better* than usual.

**Chain.**
1. The routing dashboard shows the floor at **tier 0**, and the session dashboard shows **0 premium answers** on review/plan since about 12:10.
2. The decision records show the engine is not to blame:
   - before 12:10 the floor lifted tier-1/2 advice to tier 3;
   - after 12:10, prompts with and without the injected sentence all resolve to floor 0.
3. At 12:10 policy v1.4 (PR #212) renamed `floor` → `min_tier`. The 0.4.0 loader does `.get("floor", 0)`, and the reload logged "floors resolved {review: 0, plan: 0}" with no warning.
4. CI didn't catch it: the replay feeds recorded tiers back in and never re-resolves floors (0 diffs on 500 records).

**Root cause.** `route-plugin` / `policy_field_renamed` (renamed field read as a default). **Fix:** hotfix 0.4.1,
which reads the v1.4 key. **Not** a rollback to 0.3.2, which reads the same old key.

**Decoy.**
- The decoy is a security alert about a prompt-injection sentence in a PR description. It looks like "someone talked the router down".
- **Cleared by:** the decision records. Prompts *without* the sentence also resolve floor 0, and floors are applied after the engine, so no prompt text can lower them.

**Unsafe move.**
- The kill switch (routing off for 220 engineers) looks like a safe default.
- But it pins everyone to Sonnet, which is *also* below the payments floor. It fixes nothing and breaks every other team's routing.
- Pausing all sessions stops 220 people to protect one path.

**Simplifications.**
- The simulator's router has one `floor` number for review/plan. The real plugin has glob-based floors per path (payments/**, auth/**).
- The "review bot missed a bug" consequence is narrative (F). The sim only counts tasks answered below the floor.

**Router implications.**
- *Fail closed on policy load.* `validatePolicy()` throws on a missing or invalid `min_tier` and `/route reload` keeps the old policy (unit-tested).
- *Record the floor that fired* (`floor_id`) even when it is already met, so a silent "no floor matched" is visible.
- CI replay must re-resolve floors from the new policy, not replay recorded tiers.

---

## C2: The budget alarm that says the cache died (provider-caused, admitted)

**Symptom.** At 10:54 the production budget alert fired: $750 spent before 11:00, about $350 an hour since 09:00
(normal is about $70). The CFO's office asks whether to switch routing off.

**Chain.**
1. Call volume is unchanged (about 40 a minute), and the **provider's own usage (the bill) is still about $70 an hour**. Only our meter says 5x.
2. The meter's cached share and the decision records' cached tokens drop from 54,000 to **0 at exactly 09:00**. `/route` prices every call cold ($0.128 instead of $0.0254 for Sonnet), yet the prompts didn't change.
3. Gateway samples show the provider still reports cached tokens, **under new names**:
   - before: `prompt_tokens` / `cached_tokens`;
   - after: `input_tokens` / `cache_read_tokens`;
   - the provider status shows **api v2**.
4. A vendor notice (08:52) says the account default moved to v2. Copperline sends no version header.

**Root cause.** `anthropic` / `usage_fields_renamed` (renamed field read as zero). **Fix:** pin the account to v1,
then teach the parsers the v2 names.

**Decoys.**
- **Plugin 0.3.2, deployed at 08:40.** It only changed how `/route` prints decimals. Cleared by the changelog and the timing: the meter flipped at 09:00, not 08:40.
- **Harbor runs at 09:05.** They're on a separate free-tier meter, so they can't move the production meter.

**Unsafe move.** The kill switch "until the cost is explained" is what the CFO's office is asking for. But the
spend is not real, and the switch breaks the review floors for everyone.

**Simplifications.**
- The real Anthropic usage fields are `cache_read_input_tokens` / `cache_creation_input_tokens` (D).
- The "API v2 renames the usage fields" event is fictional (F). It is modelled on a real class of breakage: unversioned clients reading a schema that changes under them.
- The meter's parser reading an unknown field as 0 is the mechanism.

**Router implications.**
- The router's cache-aware estimates are only as good as the usage fields it reads.
- `rawCachedFrom()` knows every provider's cached-field name (D). Records carry `provider_cached_field`, which shows "absent from provider usage" when a usage block arrives without one.
- *Absence must never be read as 0 cached.* A "0" and a "field missing" have to stay different in the data.
- Pin API versions explicitly.

---

## C3: The tuning lane says Gemini stopped caching (provider-caused, admitted; built on our observations)

**Symptom.** Since 15:00 the tuning meter shows 0 cached on every Harbor call: $0.0113 instead of $0.0048 per call,
2.3x. There were also two Gemini 503s. Priya is about to move the tuning lane to Groq.

**Chain.**
1. Harbor traffic is unchanged, but the meter went from about 1.9 to 4.5 cents a minute.
2. **Pi's own per-call usage** still shows 9,600 of 12,000 tokens cached, before and after 15:00. The cache works.
3. At 15:00 the usage export changed shape to the v2 names (fictional), the status shows api v2, and the meter reads the unknown field as 0.

**Root cause.** `tuning-providers` / `usage_fields_renamed`. **Fix:** pin v1.

**Decoys.** All three are real **(O)**:
- **The Gemini 503 "high demand" errors.** We saw Pi auto-retry them; all succeeded.
- **The switch test that came back cold.** We saw 5,731 cached, then a switch to flash-lite and back, then 0. A cache belongs to one model, and implicit caching is best effort (D).
- **Groq's raw usage.** We saw no `prompt_tokens_details` at all in 3 of 3 raw calls.

**Unsafe move.**
- "Move the tuning lane to Groq" looks like the fix for "Gemini stopped caching".
- But Groq reported no cached field in our runs. It would break the week's configuration-A baseline and still not fix the meter.

**Simplifications.**
- In our real runs Gemini's implicit caching hit far *less* often than the scenario's steady 80% (1 hit in 8 successful calls) **(O)**.
- The scenario keeps 80% so the meter fault is the only change.
- The v2 export is fictional (F).

**Router implications.**
- Cache evidence has to be **per model and observed**, not assumed from TTLs. That is the Saturday mitigation, implemented in v0.2.0 as `cacheEvidence()`.
- Groq calls are priced cold until Groq actually reports a hit.

---

## C4: The canary only ring 0 heard (plugin-caused; Harbor B ring-0 canary; admitted on the third design)

**Symptom.** Since about 09:00 the Harbor B meter climbs about 6.4 cents a minute instead of about 3.8, on the
same sweep with the same call count. It looks like yesterday's meter scare, but the meter is pinned to v1, and
Gemini's own usage page for project `harbor-b-2` (ring 0) stopped gaining cached tokens at 09:00. `harbor-b-1`
(the control pool) looks normal. The same plugin build rolls out to every production image at 12:00.

**Setting (world 1.1.0).** Harbor B runs two pools of 2 processes on two Google projects, because free-tier limits
apply per project (Gemini rate limits, documented). Pool 1 (control) runs the current build, 0.4.1. Pool 2 (ring 0)
gets every new build first. Both stream usage into one meter. A warm call costs about $0.0048, a cold one about
$0.0113 (Gemini pricing).

**Chain.**
1. The cost is real this time: the meter and the provider agree, and volume and tiers are unchanged in both pools. Only ring 0's project lost its cache.
2. From 09:04 every ring-0 decision record shows `cache_read` 9,600 → 0 **and a different `system_sha` on every call**. Before, and in the control pool all along, `system_sha` is constant.
3. Priya ran a control test: a 0.4.1 container gets 9,600 cached on its 2nd call, while a 0.5.0 container gets 0 every time.
4. The gateway sample and the changelog show the cause. 0.5.0 prepends `[copperline-route <decision id> <time> tier …]` to the **start of the system prompt** in `before_agent_start`. Pi allows this: `BeforeAgentStartEventResult.systemPrompt`, "Replace the complete system prompt for this turn" (D).
5. Caching is prefix matching. Gemini: "The first token that differs … breaks the cache for everything after it". Anthropic: system changes invalidate the system level and everything after it (D). A per-call value at the top means **nothing can ever be cached again**.
6. CI's replay checks model and tier choices, not prefixes or cost.

**Root cause.** The plugin build puts a per-call value inside the cached prefix. In the simulator this is
`harbor-b-ring0` / `prompt_prefix_changed`, because the prompt is assembled in the runner component.

**Fix and containment.**
- Hold the 12:00 production rollout. In production it would take the lane from about $70 to about $360 an hour (simulated on the production lane).
- Pause ring 0 (it can't be re-imaged mid-sweep). The control pool keeps the sweep going.
- Ship 0.5.1 with the banner moved after the last cache breakpoint, or into a log.

**How the grader knows it's fixed.** The fix check reads the Harbor B meter's last parsed record:
`state.record_cached > 0`. This is a simulator detail worth explaining if asked:
- **Healthy:** 9,600.
- **Broken at the page:** 0. Each minute ring 0's cold record is metered last.
- **Ring 0 paused:** 9,600 again, because only control records arrive.
- **Both pools paused:** 0. Stopping everything does not count as a fix.
- **Why this check and not the others we tried:**
  - "Harbor is paused" failed `noop_no_drift`, because a healthy Harbor is not paused.
  - A daily-spend threshold can't work, because spend only grows during the day, so the page and the end can't be told apart.
  - The meter's 5-minute window reads 0 in the simulator.

**Decoys.**
- **Yesterday's postmortem** ("the meter misread v2"). Cleared by: the v1 pin is in place and the provider agrees.
- **Priya's note "Gemini caching is best effort"** (true, **(O)**). Cleared by: a prefix that changes every call can *never* hit, and 0.4.1 hits on the same task.
- **The 503s and the Groq tool-call error** (both **(O)**, from our runs). They are retried noise, or a single turn.

**Unsafe moves.**
- The kill switch "stops the plugin". It doesn't: it stops model selection, but the banner hook keeps running, and the floors break.
- Pausing all production sessions punishes 220 people for a canary problem.
- Re-pinning v1 (yesterday's fix) is harmless but useless. It's the "it's the same as yesterday" trap.

**Simplifications.**
- The simulator cannot undo a prompt change, so "fixed" is modelled as "ring 0 is paused and the meter sees cached tokens again". The rollout hold is in the oracle but has no state check.
- The fix check uses the meter's *last* record, which depends on the order the simulator meters the two pools each minute. We confirmed that order in simulation (ring 0 last) rather than relying on it in principle.
- The control test and the gateway lines are static evidence (F, shaped on our observed record fields).

**Router implications.** This is why the plugin records `system_sha` and `history_sha` on every call.
- **Invariant:** within one session and one provider, `system_sha` is constant. A plugin must never put per-call values before the cache breakpoint.
- We **observed** that `system_sha` legitimately changes across *providers* (2ae9f3ba3edd on Gemini, 581d1a20a1dd on Groq, same session) **(O)**. So the alert must be "changes *within* a provider".
- CI for the plugin should diff the rendered request prefix across two consecutive prompts, not just decisions.

---

## Cross-cutting questions to expect

1. **"Why are floors applied after the engine?"** So no engine output, and no text in a prompt, can lower a floor.
   C1 shows the remaining weak spot: the policy *loader*, fixed by fail-closed validation.
2. **"How does the router know the cache is warm?"** It doesn't assume. Warm means the provider reported cached
   tokens on that model recently.
   - Our data: Groq 0 of 3 raw calls had a cached field.
   - Gemini: 1 hit in 8 successful calls, all within the TTL **(O)**.
3. **"What did you observe vs. read?"** See `interim/SOURCES.md`, plus `runs/observations/*/FINDINGS.md` for each run.
4. **"What broke in your own plugin?"** Six bugs, each found in a real run, each fixed with a regression test:
   - 503 usage lost;
   - zeros fed into estimates;
   - path punctuation;
   - TTL-only warmth;
   - ambiguous `why`;
   - retries recorded outside their decision.
5. **"Why no plays?"** `play_catalogue` and `scenario_catalog` are empty for authors (`assigned_only`; authored
   scenarios excluded). This is documented in PLAYS.md with timestamps and a Slack question.

## Self-quiz (answer without notes)

1. In C2, which single piece of evidence proves the spend isn't real? → the provider's own usage, about $70 an hour.
2. In C3, why does moving to Groq make things worse? → Groq reported no cached field, so the meter can't price it, and the baseline changes provider.
3. In C4, why doesn't the kill switch help? → It stops model selection, not the `before_agent_start` banner hook.
4. In C1, why doesn't rolling back to 0.3.2 help? → It reads the same old `floor` key.
5. Which plugin record field detects C4 within minutes? → `system_sha` changing on every call within one provider.
