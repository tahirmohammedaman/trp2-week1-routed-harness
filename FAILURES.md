# Failures

Every failure of our plugin seen in our runs, labelled observed, with the file that shows it. Each
is matched to a scenario in PREDICTIONS.md where one fits (C1–C4). Then the predictions are scored
with a Brier score.

"Failure of the plugin" means a routing decision that made a task worse, or a plugin behaviour that
broke a rule it claims. Harness and infrastructure failures (network outage, free-tier quotas, slow
GitHub) are not plugin failures; they are in KNOWN_GAPS.md (gaps 12–19).

## In the held-out Best runs

<!-- failures: held-out begin -->
(filled in from traces/ after the held-out Best runs; `scripts/failures.py`)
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
(filled in by `scripts/failures.py traces/` after the held-out Best runs)
<!-- failures: brier end -->
