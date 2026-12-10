# Admission results

Project assignment `affffb83-53dd-4ce0-b6fb-3ee1252be91c` (Week 1 Interim: A World Where Routing Fails).
World: `software/tahirmohammedaman-copperline-agent-platform` 1.0.0 (14 components; world hash
`sha256:c8be0829af21f32b3aa6faa23753f7b2a0cbce4eb2be2e1420434138fe74c7f3`), saved over the Sim Hours MCP
server. The platform adds the handle prefix `tahirmohammedaman-` to every id; the files in `interim/world/`
use the ids without it.

Every scenario was saved with `project_save_package` and checked with `project_scenario_check`. Times
are the check's `finished_at`, in UTC and East Africa Time (EAT = UTC+3), all on Wednesday 9 December 2026.
`project_status` at about 15:26 UTC showed every world check green and "2 of 3 admitted"; C3 passed a
minute later, which completes the "3 admitted" requirement.

| # | Scenario (version) | Cause | Result | Passed at | Check job | Report id | Scenario hash |
|---|---|---|---|---|---|---|---|
| C1 | `payments-review-off-floor` (1.0.0) | plugin | **admitted** | 15:00:44 UTC (18:00 EAT) | `ab6a63c2-ee64-421b-9cc4-fb4edbcecbc2` | `01a25b52-35c5-71a7-b992-48216da8bcdc` | `sha256:431ede8780e80ef1cd14221ff8380b7989a2fb1534be39be0feca94b39ac1056` |
| C2 | `budget-alarm-cache-blind` (1.0.0) | provider (production lane) | **admitted** | 15:13:10 UTC (18:13 EAT) | `08fdc50e-674b-403e-9107-d4883429de71` | `01a25b5d-98fc-7035-8ac5-baa0c88592af` | `sha256:3e4ea064005372be353691169fd3fd71a5b488bcb0fffb2f40d075f23dcac93b` |
| C3 | `tuning-cache-looks-dead` (1.0.0) | provider (tuning lane, built on our observations) | **admitted** (second check) | 15:26:59 UTC (18:26 EAT) | `d7f0410d-f30e-4b4e-ba80-755d44d87cd7` | `01a25b6a-413a-75d2-8a1a-1bce5cd7bfc9` | `sha256:53a4cd8777764f8baed0aa2aa0c9de479112f8013a94c54c3f0a2af066d52d11` |

## Failed checks and what we changed

- **C3, first check** (job `5602ea24-91b2-4eb2-98be-1d67e79b6873`, report `01a25b65-ab72-76dd-b7b0-4c8193a39462`,
  failed 15:21:59 UTC). `oracle_5x` returned `symptom_not_in_evidence`: "no diagnostic evidence differs
  from the fault-free world". Both diagnostic items (`ev-pi-usage` and `ev-usage-export`) were static
  samples, which are identical with and without the fault. Fix: the diagnostic pair became the live tuning
  meter (`ev-tuning-meter`, which changes when the fault starts) and the usage-export sample. Nothing in
  the public half changed. The other failed codes in that report (`noop_no_drift`, `baselines_fail`,
  `browser_headless_match`, `leakage`) came from the same run, and the second check re-ran them all.

Compile errors fixed before saving (rejected at save, never checked): KB doc ids need the `kb-` prefix;
`grader` belongs in sealed.yaml; fault ids must be opaque hex; evidence notes are capped at 500
characters; the reporter's card must have a `saw` line that covers what the brief says they saw; disclosure
tags cannot contain spaces.
