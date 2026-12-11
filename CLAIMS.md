# Claims

Each claim has its confidence and the file behind it. Confidence means how sure we are that the
claim holds beyond the runs named: **high** means checked several ways or by tests, **medium** means
one or two observations, **low** means plausible but thin. Nothing here reaches beyond the five
held-out tasks and our own probes. Gaps are in KNOWN_GAPS.md.

## About the held-out results

<!-- claims: results begin -->
(written from RESULTS.md after the held-out runs)
<!-- claims: results end -->

## About the plugin

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| P1 | The plugin was loaded in every Best Harbor run and decided every LLM call of the agent loop. | high | each `traces/<task>.jsonl` starts with `plugin_loaded` (`harbor: true`). The `decision` records number the session's assistant messages (`runs/Best/*/*/agent/pi/sessions/`). |
| P2 | Floors are applied after the engine. No engine output, and no text in the task, can take a call to `payments/` or `auth/` below the strong tier, except the disclosed Gemini thought-signature case. | high for the code; untested in held-out runs | tests `router: floors apply after the engine; injected task text cannot lower them` and `policy: a floor with a renamed or bad min_tier is rejected` (`plugin/test/core.test.ts`). No held-out task touched those paths (`scripts/failures.py`, C1). |
| P3 | Every switch is priced before it happens, and every decision records the stay and switch estimates against the other tier. | high | `plugin/src/router.ts` (`estimateFor` on every candidate switch); `estimate_other_tier` in every record from policy 1.0.0 on (`traces/`); extension test `plugin_loaded record, per-call decisions ...` |
| P4 | Switch estimates overstate the cost of switching back to a model used a few calls earlier, because they price the target cold. | medium (one decision) | `runs/tuning/ASPP__pelita-863/Best-20261211T193904Z-tune-rc5`, call 10: estimate 15,515 tokens uncached; reported 2,183 uncached + 14,272 cached. KNOWN_GAPS.md gap 20. |
| P5 | Routing can be turned off at once: `/route off` or `ROUTE=off` pins configuration A's model for every later call. | high | extension test `kill switch: /route off pins configuration A's model ...`; `plugin/extension/copperline-route.ts` (`off`). |
| P6 | Compaction resets the cache ledger for all models. | medium: unit test only, no compaction seen in Harbor runs | extension test (the `session_compact` part); KNOWN_GAPS.md gap 15. |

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
