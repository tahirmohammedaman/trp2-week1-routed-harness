# Claims

Each claim has its confidence and the file behind it. Confidence means how sure we are that the
claim holds beyond the runs named: **high** means checked several ways or by tests, **medium** means
one or two observations, **low** means plausible but thin. Nothing here reaches beyond the five
held-out tasks and our own probes. Gaps are in KNOWN_GAPS.md.

**How small a difference these runs can show.** Each configuration ran the five held-out tasks once.
A pass rate moves in steps of one task (20 points), so a smaller drop cannot be seen at all, and
even a two-task gap would not be convincing: 2/5 against 0/5 has a one-sided Fisher exact p of
10/45 = 0.22. "Best passed the same tasks as A" (R1) therefore means no difference was seen, not
that routing costs no quality.

## About the held-out results

<!-- claims: results begin -->
| # | Claim | Confidence | Evidence |
|---|---|---|---|
| R1 | On the five held-out tasks, Best passed the same two tasks as A (copier, fusesoc). B passed one (fusesoc). Routing neither gained nor lost a pass. | high for these five tasks; says nothing about pass rates beyond them (one run each, KNOWN_GAPS.md gap 10) | `RESULTS.md`; `runs/*/*/*/result.json` |
| R2 | Best's total reference cost was 42% below A's ($3.86 vs $6.69). Almost all of the saving came from the three tasks nobody passed ($2.20 vs $5.30). On the two tasks both passed, Best cost 19% more ($1.66 vs $1.39). | high for the arithmetic; low that routing caused the saving: A's pyinfra trial ran to the agent timeout (207 calls), and the runs are not repeated | `RESULTS.md` per-task table |
| R3 | Routing put 447 of Best's 476 calls (93.9%) on the strong model. The signals `no_progress` and `same_file_edited` held it there. | high | `traces/*.jsonl`; FAILURES.md H1 |
| R4 | Step-down estimates came within about 2x of reported usage, and they overstated: the reported cost of the next 3 calls was 0.52 to 1.03 of the switch estimate. Switch-back estimates overstated by about 2x (0.39 to 0.57), because they price a warm target cold. | high for these 10 switches; medium beyond them | `scripts/switch_check.py`; RESULTS.md; KNOWN_GAPS.md gap 20 |
| R5 | Each step-down paid for itself while it lasted. The reported cost of 3 calls on Lightning ($0.004 to $0.010) was below the estimate for staying on Step 5 ($0.012 to $0.044) on every step-down. | medium: the stay figure is an estimate, since the strong model was not run on those calls | `scripts/switch_check.py` |
| R6 | Best's median latency per call (5.0 s) was lower than A's (6.9 s). | low: the three configurations shared one NIM key and the pacer at the same time (gap 11), so the latency is not the model's alone | `RESULTS.md` |
<!-- claims: results end -->

## About the plugin

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| P1 | The plugin was loaded in every Best Harbor run and decided every LLM call of the agent loop. | high | each `traces/<task>.jsonl` starts with `plugin_loaded` (`harbor: true`). The `decision` records number the session's assistant messages (`runs/Best/*/*/agent/pi/sessions/`). |
| P2 | Floors are applied after the engine. No engine output, and no text in the task, can take a call to `payments/` or `auth/` below the strong tier, except the disclosed Gemini thought-signature case. | high for the code; untested in held-out runs | tests `router: floors apply after the engine; injected task text cannot lower them` and `policy: a floor with a renamed or bad min_tier is rejected` (`plugin/test/core.test.ts`). No held-out task touched those paths (`scripts/failures.py`, C1). |
| P3 | Every switch is priced before it happens, and every decision records the stay and switch estimates against the other tier. | high | `plugin/src/router.ts` (`estimateFor` on every candidate switch); `estimate_other_tier` in every record from policy 1.0.0 on (`traces/`); extension test `plugin_loaded record, per-call decisions ...` |
| P4 | Switch estimates overstate the cost of switching back to a model used a few calls earlier, because they price the target cold. | medium (one decision) | `runs/tuning/ASPP__pelita-863/Best-20261211T193904Z-tune-rc5`, call 10: estimate 15,515 tokens uncached; reported 2,183 uncached + 14,272 cached. KNOWN_GAPS.md gap 20. |
| P5 | Routing can be turned off at once: `/route off` or `ROUTE=off` pins configuration A's model for every later call. | high | extension test `kill switch: /route off pins configuration A's model ...`; `plugin/extension/copperline-route.ts` (`off`). |
| P6 | Compaction resets the cache ledger for all models, and the next stay/switch estimate prices staying cold (`cold_reason: "compaction"`, since a5eb768). | medium: unit test only, no compaction seen in Harbor runs | extension test (the `session_compact` part); core test `estimate: after a compaction staying is priced cold`; `plugin/src/estimator.ts` `estimate()`; KNOWN_GAPS.md gap 15. |

## About the platform (findings nobody asked for)

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| F1 | In Pi 1.8.0, Gemini 3.8 Flash cannot take back a turn that holds another model's tool calls: HTTP 400 "Function call is missing a thought_signature". Pi drops a foreign model's signatures (`pi-ai/dist/api/google-shared.js`, `resolveThoughtSignature`). | high | `runs/observations/20261211T154831Z-midturn-switch-probe/` (nem2gem fails; gem2nem, nem2kimi and kimi2nem work). |
| F2 | Pi 1.8.0 does not retry the Gemini free tier's 429. Google's text says "check your plan and billing details", and Pi's retry classifier treats any error that mentions "billing" as permanent, so one 429 ends the task. | high | `pi-ai/dist/utils/retry.js` (`NON_RETRYABLE_PROVIDER_LIMIT_ERROR_PATTERN` contains `billing`); `runs/A/copier-org__copier-2646/A-20261211T163943Z` (ends on the 429, `willRetry: false`). |
| F3 | The Gemini 3.8 Flash free tier allows 5 requests per minute and 20 per day per project. That is too few for one SWE-rebench configuration. | high (Google's own quota ids in the 429 bodies) | `runs/observations/20261211T193000Z-nim-strong-model-and-switch-probe/FINDINGS.md`; quota ids `GenerateRequestsPerMinutePerProjectPerModel-FreeTier` (5) and `...PerDay...` (20). |
| F4 | Step 5 preview and Nemotron 3.5 Lightning on NIM take back each other's turns mid-task in both directions. | high for this pair (two probes, plus switches in Harbor tuning runs) | `runs/observations/20261211T193000Z-nim-strong-model-and-switch-probe/` (`step2nem`, `nem2step`); `runs/tuning/ASPP__pelita-863/Best-20261211T193904Z-tune-rc5` (3 switches, reward 1). |
| F5 | NIM reports cached tokens (`usage.prompt_tokens_details.cached_tokens`), and its prompt cache seems to span sessions on one key. | high for reporting; low for spanning sessions (one observation) | decision records' `provider_cached_field`; `nem2step/switch-probe.jsonl` (Step 5's first call read 1,408 cached tokens). |
| F6 | `pi.setModel()` called from `turn_end` takes effect at the very next LLM call. | high | `runs/observations/20261211T161130Z-midrun-setmodel/`. |
| F7 | Under podman-compose, a Harbor `--extra-docker-compose` overlay with `volumes:` replaces the trial container's mounts instead of adding to them; Harbor still copies the logs out at the end. | medium (one run) | `B-20261211T173949Z` (`podman inspect` showed only the overlay mount); KNOWN_GAPS.md gap 19. |
