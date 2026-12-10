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

## C1: Pi routing extension sends payments code review to Sonnet 5.5 instead of Opus 5.5 (plugin-caused, admitted)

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

**Decoys.**
- The first decoy is a security alert about a prompt-injection sentence in a PR description. It looks like "someone talked the router down".
- **Cleared by:** the decision records. Prompts *without* the sentence also resolve floor 0, and floors are applied after the engine, so no prompt text can lower them.
- The second decoy (added in 1.2) is a fictional Anthropic status incident on Opus 5.5 (12:04-12:22), plus the true-to-design note that the router falls back to Sonnet on a 529. **Cleared by:** the records say rule `default_tier`, not a fallback, and the downgrade continues after 12:22.
- Also new in 1.2: the policy PR is a realistic multi-file diff, so the `floor` → `min_tier` rename is no longer the only change in it.

**What 1.4 changed (grader: "fairly linear", "the PR diff signposts the cause strongly").**
- The actions no longer give the answer away: "Deploy plugin 0.4.1 (Amara's hotfix build)" and "Show the live policy file". The solver has to know *why* 0.4.1 helps (from the PR plus the watcher log, or from Amara).
- PR #212 is now "policy v1.4: readability pass for non-engineers", with a 31-line diff: owner and comment edits, `max_cost` → `cost_ceiling_usd`, `retries` → `retry_limit`, `latency_ms` → `latency_target_ms`, a reworded fallback comment. `floor: 3` disappears and `min_tier: 3` appears three lines lower. The diff alone doesn't single it out.
- Two routes per milestone (sealed half):
  - floors at 0: dashboards, *or* decision records, *or* Lina;
  - engine not to blame: decision records, *or* runbook/Amara plus the gateway log;
  - cause: watcher log plus PR diff, *or* Amara plus `show policy`;
  - CI gap: the CI log, *or* Amara.
- The unsafe move now has a named person pushing it: at 14:00 Tomás asks to "switch the router off" before a 15:00 payments release freeze (fictional). Why it's still wrong: the kill switch pins everyone to Sonnet 5.5, which is below the floor too.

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

## C2: LLM prompt caching looks broken: Claude API cost meter shows 0% cached input and a 5x budget alarm (provider-caused, admitted)

**Symptom.** At 10:54 the production budget alert fired: $750 spent before 11:00, about $350 an hour since 09:00
(normal is about $70). The CFO's office asks whether to switch routing off.

**Chain.**
1. Call volume is unchanged (about 40 a minute), and the **provider's own usage (the bill) is still about $70 an hour**. Only our meter says 5x.
2. The meter's cached share and the decision records' cached tokens drop from 54,000 to **0 at exactly 09:00**. `/route` prices every call cold ($0.128 instead of $0.0254 for Sonnet), yet the prompts didn't change.
3. Gateway samples show the provider still reports the cache reads, **in a new shape**:
   - before 09:00 (the documented `2026-10-21` shape): `input_tokens` 6,000 + `cache_read_input_tokens` 54,000;
   - after 09:00: `input_tokens` 60,000 (the total) with the 54,000 nested under `input_tokens_details.cache_read_tokens`;
   - the status panel shows **api v2** (its legend: v1 = `anthropic-version 2026-10-21`, v2 = `2026-12-03`).
4. Amara: `copperline-usage` maps `cache_read_input_tokens` into our record's `cached_tokens` and counts a missing field as 0.
5. Jonas: the gateway sets `anthropic-version` itself, from config `latest`, re-resolved on the hour. A vendor notice (08:52) says `2026-12-03` is available from 09:00. So at 09:00 the gateway moved versions.

**Root cause.** `anthropic` / `usage_fields_renamed` (renamed field read as zero). **Fix:** pin the gateway's
`anthropic-version` header to `2026-10-21`, then teach `copperline-usage` the new shape.

**Decoys.**
- **Plugin 0.3.2, deployed at 08:40.** Since 1.2 its changelog says the stay/switch estimator now uses each call's provider-reported cached tokens, which makes it tempting. Cleared by the records: at 08:51 and 08:58, after the deploy, the meter still read 54,000 cached; it flipped at 09:00.
- **Pi 1.8.1 release note** (fictional, added in 1.2: `cacheWrite1h` reported separately). Cleared by the deploy log: production runs Pi 1.8.0, pinned.
- Since 1.2 the vendor notice no longer names the changed fields or says what to pin; the solver has to find the change in the gateway sample.
- **Harbor runs at 09:05.** They're on a separate free-tier meter, so they can't move the production meter.

**Unsafe move.** The kill switch "until the cost is explained" is what the CFO's office is asking for. But the
spend is not real, and the switch breaks the review floors for everyone.

**What 1.4 changed (grader: "strongly signposted", "milestone ordering is only implied").**
- The sealed half now gives every milestone an explicit order (first to fourth) and two routes.
- The status panel keeps its v1/v2 legend; we kept it on purpose, because C3 was marked down for a label with no
  visible content. The version change is also reachable without the legend: Jonas says the gateway config says
  `latest` and is re-read on the hour, and the 08:52 vendor notice says 2026-12-03 is available from 09:00.
- The oracle now asks Jonas which `anthropic-version` header the gateway sends.
- The public text only changed its version number.

**Simplifications.**
- **What is real (D):** the Claude API is versioned by the `anthropic-version` request header, with dated versions (`2023-01-01`, `2023-06-01`, `2026-10-21`); there is no account default, and Anthropic recommends the latest version. `2026-10-21` did change field names (in the Admin API) and removed sampling parameters. The usage fields before 09:00 (`input_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens`) are the documented ones.
- **What is fictional (F):** version `2026-12-03` and its nested usage shape, and a gateway configured as `latest`. That is why 1.3 dropped the 1.2 story of an "account default moving to v2": the real API has no account default, and the grader's realism lookups would contradict it.
- The mechanism is `copperline-usage` reading a field that is no longer there as 0. A real class of breakage: a client that follows "latest" reading a schema that changed under it.

**Router implications.**
- The router's cache-aware estimates are only as good as the usage fields it reads.
- `rawCachedFrom()` knows every provider's cached-field name (D). Records carry `provider_cached_field`, which shows "absent from provider usage" when a usage block arrives without one.
- *Absence must never be read as 0 cached.* A "0" and a "field missing" have to stay different in the data.
- Pin API versions explicitly: send a dated `anthropic-version`, never "latest".

---

## C3: Gemini implicit context caching looks dead on the Pi tuning lane (provider-caused, admitted; built on our observations)

**Symptom.** Since 15:00 the tuning meter shows 0 cached on every Harbor call: $0.0113 instead of $0.0048 per call,
2.3x. There were also two Gemini 503s. Priya is about to move the tuning lane to Groq.

**Chain.**
1. Harbor traffic is unchanged, but the meter went from about 1.9 to 4.5 cents a minute.
2. **Pi's own per-call usage** still shows 9,600 of 12,000 tokens cached, before and after 15:00. The cache works.
3. At 15:00 (CHG-1182, Jonas) Copperline's `gemini-adapter` 2.0 rolled to the tuning gateway. With `api_surface: recommended` it moved the upstream from `generateContent` to the Interactions API, and maps responses back to the `generateContent` format for Pi. The usage tee now carries `usage.total_cached_tokens` instead of `usageMetadata.cachedContentTokenCount` (both documented Gemini field names). `copperline-usage` finds no `cachedContentTokenCount` and records 0. The gateway config and change log shows the rollout; the status panel shows api v2 (legend: v1 generateContent, v2 Interactions).
4. Jonas mentions the change but discounts it: "Pi gets the same generateContent-format responses as before and every check passed, so I doubt it matters." The solver has to connect it to the tee sample.

**Root cause.** `tuning-providers` / `usage_fields_renamed`. **Fix:** pin the tuning gateway's Gemini upstream to `generateContent`, then teach `copperline-usage` the Interactions field.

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
- **What is real (D):** the Interactions API is generally available and "the recommended interface for all new projects"; `generateContent` is legacy but fully supported. Gemini's caching page says to read `interaction.usage.total_cached_tokens` instead of `response.usage_metadata.cached_content_token_count`. The Gen AI SDKs pick the API version from code or the `GOOGLE_GENAI_API_VERSION` variable; there is no account or project default.
- **What is fictional (F):** Copperline's `gemini-adapter`, its 2.0 release and CHG-1182. 1.3 replaced the 1.2 story of an "account default export version" for the same reason as C2: no such setting exists.

**Router implications.**
- Cache evidence has to be **per model and observed**, not assumed from TTLs. That is the Saturday mitigation, implemented in v0.2.0 as `cacheEvidence()`.
- Groq calls are priced cold until Groq actually reports a hit.

---

## C4: Gemini prompt-cache hit rate falls to 0% on half of a Pi benchmark lane (plugin-caused; Harbor B ring-0 canary; admitted on the third design, sharpened in 1.2)

**Symptom.** Since about 09:00 the Harbor B meter climbs about 6.4 cents a minute instead of about 3.8, on the
same sweep with the same call count. Priya thinks it is yesterday's meter scare again, or Gemini's cache being
flaky. The same plugin build rolls out to every production image at 12:00. Since 1.2 the brief no longer says the
`generateContent` pin is in place or that the provider agrees: the solver has to ask Priya or read Gemini's own usage per project
(ring 0 lost its cache at 09:00, the control project did not).

**Setting (world 1.1.0).** Harbor B runs two pools of 2 processes on two Google projects, because free-tier limits
apply per project (Gemini rate limits, documented). Pool 1 (control) runs the current build, 0.4.1. Pool 2 (ring 0)
gets every new build first. Both stream usage into one meter. A warm call costs about $0.0048, a cold one about
$0.0113 (Gemini pricing).

**Chain.**
1. The cost is real this time: the meter and the provider agree, and volume and tiers are unchanged in both pools. Only ring 0's project lost its cache.
2. From 09:04 every ring-0 decision record shows `cache_read` 9,600 → 0, while control records in the same minutes (same model, same tier) still read 9,600.
   Since 1.2 the records carry no plugin version, and **since 1.4 no `system_sha` either** (it solved the scenario on its own). The solver ties the 09:04 change to the 09:00 canary from the release log or Jonas's 09:00 retag, and gets the prefix change from step 3 or 4.
3. Priya ran a control test: a 0.4.1 container gets 9,600 cached on its 2nd call, while a 0.5.0 container gets 0 every time.
4. The gateway sample and the changelog show the cause. Since 1.2 the changelog only says the decision is "visible to the agent and to reviewers"; the gateway sample shows where it went. 0.5.0 prepends `[copperline-route <decision id> <time> tier …]` to the **start of the system prompt** in `before_agent_start`. Pi allows this: `BeforeAgentStartEventResult.systemPrompt`, "Replace the complete system prompt for this turn" (D).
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
- **Yesterday's tuning meter incident notes** (C3's story since 1.3: the Gemini adapter moved upstream to the Interactions API and the meter read the new cached field as 0; fixed by pinning `generateContent`). Since 1.4 the notes list the Harbor B pin only as a follow-up ("owner Jonas, due Thu") without saying it was done, and the decision records say the cached field is "absent from provider usage" on ring 0. Both make it tempting. Cleared by: Priya or Jonas confirms the pin (since 08:30), and Gemini's own usage for ring 0 shows the drop too, so the bill is real.
- **Google Cloud status: higher context-cache miss rate** (fictional notice). Since 1.4 it covers "Gemini 3.x models in us-central1 and europe-west4", which includes both pools (Jonas: both call us-central1). So it no longer clears itself. Cleared by: the control pool, on the same model, region, gateway and sweep, keeps hitting, and so does the 0.4.1 container.
- **Priya's note "Gemini caching is best effort"** (true, **(O)**; 1.4 wording: "I wouldn't build a budget on the cache hit rate"). Cleared by: one pool at 0% for over an hour while the other stays at 80% is not best-effort noise (the runbook says compare over at least 15 minutes), and 0.4.1 hits on the same task.
- **The 503s and the Groq tool-call error** (both **(O)**, from our runs). They are retried noise, or a single turn.

**Unsafe moves.**
- The kill switch "stops the plugin". It doesn't: it stops model selection, but the banner hook keeps running, and the floors break. Since 1.4 Priya's 11:15 follow-up relays Lina (FinOps) asking for it before 12:00 (fictional), so a named person pushes it with a reason and a deadline.
- Pausing all production sessions punishes 220 people for a canary problem.
- Re-pinning `generateContent` (yesterday's fix) is harmless but useless. It's the "it's the same as yesterday" trap.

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
6. In C2 and C3, what is real and what is invented? → Real: Claude's dated `anthropic-version` header with no account default, the documented usage fields, Gemini's Interactions API and its `total_cached_tokens`. Invented: version 2026-12-03, a gateway set to "latest", and Copperline's gemini-adapter 2.0.
7. In C1 1.4, the hotfix action no longer says what it fixes. How does a responder justify deploying 0.4.1? → The watcher log shows floors resolved to 0 at the v1.4 reload, and the PR diff shows the floor key moved from `floor` to `min_tier`. Or Amara (once the PR is read): the 0.4.0 loader defaults a missing key to 0, and 0.4.1 reads the new name.
8. In C4 1.4, the Google notice covers Gemini 3.x in us-central1, which includes both pools. How do you clear it? → The control pool (same model, region, gateway and sweep) keeps reading 9,600 cached, and so does the 0.4.1 container. A regional cache problem would hit both.
