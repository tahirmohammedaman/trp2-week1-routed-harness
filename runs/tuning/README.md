# Tuning runs (not in RESULTS.md)

Runs on tasks that are not held out, used to tune the policy before it was frozen at 1.0.0. Labelled
observed. Each directory is the Harbor trial as collected by `scripts/collect.py --config tuning`.

| Job | Task | Policy | Pool | Reward | What we learned |
|---|---|---|---|---|---|
| B-20261211T163348Z-smoke-tune | ASPP__pelita-863 | (B, pinned) | Nemotron 3.5 Lightning | 0 | B harness works end to end |
| Best-20261211T163349Z-smoke-tune | AbsaOSS__generate-release-notes-207 | rc.2 | Gemini 3.8 Flash / Lightning | 0 | failover left Gemini on its first 503 and could never return (thought signatures) -> rc.3 |
| Best-20261211T193904Z-tune-rc5 | ASPP__pelita-863 | rc.5 | Step 5 preview / Lightning | 1 | step-down after first edit, step back up on a failed command, both work in Harbor |
| Best-20261211T193904Z-tune-rc5 | AbsaOSS__generate-release-notes-207 | rc.5 | Step 5 preview / Lightning | 0 | latency waiver stepped down at a 30.0 s median one call after the first edit; Lightning ended without a fix -> 1.0.0 latency target 60 s |

Paced Best tuning attempts lost to Gemini's daily cap or the 16:59–17:37 UTC network outage are in
KNOWN_GAPS.md (gap 19). Their Harbor job dirs are not copied: they hold no agent work.
