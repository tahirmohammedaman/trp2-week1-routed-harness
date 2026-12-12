# Failures

Every failure of our plugin seen in our runs, labelled observed, with the file that shows it. Each
is matched to a scenario in PREDICTIONS.md where one fits (C1–C4). Then the predictions are scored
with a Brier score.

"Failure of the plugin" means a routing decision that made a task worse, or a plugin behaviour that
broke a rule it claims. Harness and infrastructure failures (network outage, free-tier quotas, slow
GitHub) are not plugin failures; they are in KNOWN_GAPS.md (gaps 12–19).

## In the held-out Best runs

<!-- failures: held-out begin -->
All five Best traces were checked (476 decision records, policy 1.0.0, signals engine). None of the
four predicted incidents happened (table at the end). We found three failures of the plugin. None
of them changed a pass into a fail, as far as the traces can show: Best passed the same two tasks
as A (RESULTS.md).

| # | Failure | Evidence | Scenario |
|---|---|---|---|
| H1 | **The signals kept Best on the strong model, so routing saved nothing where it passed.** 447 of 476 calls (93.9%) ran on Step 5. On strong-tier `stay` records, the active signals were mostly `no_progress` (217 records) and `same_file_edited` (141). Both are built so they rarely clear: `no_progress` counts every call since the last successful edit, so reading and running tests count as no progress. `same_file_edited` counts edits to one file over the whole session, so after a third edit to any file it stays on for the rest of the task (`plugin/src/features.ts`, `stepUpSignals`). On copier and fusesoc, Best cost more than A ($1.03 vs $0.91, $0.63 vs $0.49). It ran more calls on the strong model (109 vs 87 and 91 vs 77), and the cheap model's share was small ($0.02 on copier). | `traces/*.jsonl` (`engine_input.active_signals`, `tier`); receipts in the same files (`model_mix`) | none: C1–C4 are about floors and caches, not about routing that never steps down |
| H2 | **Every step-down was undone within 3 to 6 calls.** Copier stepped down at call 52 and went back up at 55. Hermes went at 64 and back at 69, fusesoc at 8 and back at 14, pyinfra at 39 and back at 42. Each step-down sent the whole prefix to Lightning uncached (for example 43,669 tokens at copier call 52). Each return read Step 5's prefix from a cache that was still warm (71,808 cached tokens at copier call 55). The round trips were cheap in money, but each one is two switches that bought little. This is T4 again, now on 4 of 4 tasks that stepped down. | the four traces, `rule_fired` `step_down` then `engine_up`/`step_up`; `scripts/switch_check.py` | none |
| H3 | **Estimates for a switch back overstate its cost about twice.** On the four switches back to Step 5, the reported cost of the next 3 calls was 0.39 to 0.57 of the switch estimate. The estimator prices the target cold, but Step 5's cache was still warm (KNOWN_GAPS.md gap 20, now seen on held-out runs). Step-ups do not depend on the estimate, so no decision changed. The logged figure is wrong all the same. | `scripts/switch_check.py` (table in RESULTS.md) | none |

Not plugin failures, and listed for completeness:
- B's hermes and ytmusicapi trials ended on a NIM 429 (KNOWN_GAPS.md gap 23). B has no plugin.
- Best's three failed tasks (hermes, pyinfra, ytmusicapi) were failed by A too. ytmusicapi cannot be
  passed here, not even by the reference solution (gap 13).
<!-- failures: held-out end -->

## In tuning runs (policies rc.2 to rc.5; runs/tuning/)

| # | Failure | Policy | Evidence | Scenario | Fixed in |
|---|---|---|---|---|---|
| T1 | **Failover on the first 503 stranded the task on the cheap model.** Call 0 went to Gemini, which answered 503 "high demand". The router failed over to Nemotron at once. Under the thought-signature rule it could never return, so all 23 successful calls ran on the cheap model, and the task failed. | rc.2 | `runs/tuning/AbsaOSS__generate-release-notes-207/Best-20261211T163349Z-smoke-tune/agent/route-decisions.jsonl`, calls 0–22 | none: no C scenario covers failover | rc.3: fail over only on Pi's last retry (3 consecutive transient failures) |
| T2 | **A refused step-up was never compensated.** 17 decision records (calls 3 and 9–22, retries included) were `no_switch:thought_signature`. The rule says a refused step-up sends sub-tasks to the strong model, but the agent never called `route_subtask`, so the strong model never helped. | rc.2 | same file, `rule_fired`; tool calls in the session: bash 18, read 2, edit 2, route_subtask 0 | none | rc.4 adds a prompt guideline for `route_subtask`. rc.5 changed the pool so step-ups happen in the main loop. Not fixed for a Gemini pool (KNOWN_GAPS.md gap 2). |
| T3 | **The latency waiver stepped down too early.** One call after the strong model's first edit, Step 5's median over 3 calls was 30.0 s, just above the 30 s target, while three trials shared one NIM key. The router stepped down to Lightning, which made 21 more calls and ended without a fix. | rc.5 | `runs/tuning/AbsaOSS__generate-release-notes-207/Best-20261211T193904Z-tune-rc5/agent/route-decisions.jsonl`, call 11 `step_down:latency` | none: C1–C4 are about floors and caches | 1.0.0: latency target 60 s |
| T4 | **A step down and a step up three calls apart.** At call 7 the task stepped down to Lightning. At call 10, one failed command made the signals engine ask for the strong tier (`engine_up`). The task passed. The switch back cost little because Step 5's cache was still warm (14,272 cached tokens). Still, it is two switches where none was needed. | rc.5 | `runs/tuning/ASPP__pelita-863/Best-20261211T193904Z-tune-rc5/agent/route-decisions.jsonl`, calls 7 and 10 | none | not changed. The 3-call spacing rule held; we judged one task too little evidence to change it. |

## Predictions against what happened

<!-- failures: brier begin -->
Computed by `python3 scripts/failures.py traces/` over the held-out Best traces:

Traces checked: 5 task(s), 476 decision record(s)

| Incident | P (PREDICTIONS.md) | Happened | (p - o)^2 | Evidence |
|---|---|---|---|---|
| C1 | 0.04 | no | 0.0016 | none found |
| C2 | 0.02 | no | 0.0004 | none found |
| C3 | 0.55 | no | 0.3025 | none found |
| C4 | 0.08 | no | 0.0064 | none found |

Brier score: 0.0777 over 4 predictions (0 is perfect; always saying 0.5 scores 0.25)

Why each prediction did not happen:

- **C3 (0.55), the largest miss.** We set it high because of what we saw before the interim: on our
  Gemini runs the provider often reported 0 cached tokens, so the cache looked dead. On 11 Dec,
  after PREDICTIONS.md was committed, the pool moved to NIM (Step 5 and Lightning; KNOWN_GAPS.md
  gap 1). NIM reports cached tokens in `usage.prompt_tokens_details.cached_tokens`, and Best's
  cache hit rate was 97.2% (RESULTS.md). The cache never looked dead, so routing never moved off
  it for that reason. The miss came from changing the pool. The prediction itself was reasonable
  for the pool it was made for, and we would give it again for a Gemini pool.
- **C1 (0.04).** No held-out task touched `payments/` or `auth/`, so no floor was ever tested. It
  did not happen, but the held-out runs do not prove the floors hold. The unit tests are the
  evidence there (CLAIMS.md P2).
- **C2 (0.02).** Pi is pinned to 1.8.0, and its usage field names did not change during the runs.
  474 of the 476 decision records have `provider_cached_field` set (the other two have no usage).
- **C4 (0.08).** The plugin never edits the request: `before_provider_request` is read-only (DESIGN.md, levels table).
  The cache hit rate of 97.2% shows the prefix stayed stable from call to call.
<!-- failures: brier end -->
