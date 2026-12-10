# Admission results

Project assignment `affffb83-53dd-4ce0-b6fb-3ee1252be91c` (Week 1 Interim: A World Where Routing Fails).
The platform adds the handle prefix `tahirmohammedaman-` to every id; the files in `interim/world/` use the ids
without it. Everything was saved with `project_save_package` and checked with `project_scenario_check` over the
Sim Hours MCP server. Times are the check's `finished_at`, in UTC and East Africa Time (EAT = UTC+3).

## Current versions (1.4.0 for C1, C2 and C4, 1.3.0 for C3, on world 1.1.0, Thursday 10 December 2026)

Version 1.4 answers the attempt-1 grader's sealed-half feedback ("fairly linear", "signposted", "decoys clearly
labelled"). The world (hash `sha256:707cb988…`) is unchanged.
- **C1:** the action titles no longer name the cause. PR #212 is a larger readability diff, and the floor key
  change is one line in it. Tomás asks for routing to be switched off before a 15:00 freeze. Each milestone
  has two routes.
- **C4:** the decision records no longer carry `system_sha`. The Google notice covers both pools, so only the
  control pool clears it. Yesterday's notes no longer show the Harbor B pin as done. Lina, via Priya, asks for the
  kill switch before 12:00.
- **C2:** the sealed half states the order of the milestones and two routes for each. The version change is
  reachable without the panel legend, through Jonas and the vendor notice. The public text is unchanged
  apart from the version.

| # | Scenario (version) | Result | Passed at | Check job | Report id | Scenario hash |
|---|---|---|---|---|---|---|
| C1 | `payments-review-off-floor` (1.4.0) | **admitted** | 13:33:46 UTC (16:33:46 EAT) | `3c19b2db-39a5-4870-b77f-1033f8e24146` | `01a26028-f356-71b4-b109-d671a99f7ae4` | `sha256:e2d57da1613f733217250cad96f3cd38de5606cc41c1cbfd5242dba1dba10aa7` |
| C2 | `budget-alarm-cache-blind` (1.4.0) | **admitted** | 14:33:55 UTC (17:33:55 EAT) | `8243143c-087b-4c25-864d-90d99c170898` | `01a26060-0804-7785-ad64-cd614264f382` | `sha256:b08b827ad527362f84548abb3549ac6a2244c3748f280fb8c3b8b868cea8618a` |
| C3 | `tuning-cache-looks-dead` (1.3.0) | **admitted** | 10:58:38 UTC (13:58:38 EAT) | see 1.3 table | `01a25f9a-ec29-708d-bac1-f857e3917de0` | `sha256:98d7f2ff4ee70539cde79c45dc1751cea72da4e1363ba3ebd7ff42afaddd4bc7` |
| C4 | `prefix-banner-cache-miss` (1.4.0) | **admitted** | 13:43:28 UTC (16:43:28 EAT) | `6a4cdc47-7a73-4d24-bf75-59e1caf2eb87` | `01a26031-d554-7247-a472-0f5d316ba2f2` | `sha256:d46f74b8aec2404f108e7c01dfc17fe09b4ae669a4386b4aebcec2867c2ba5d9` |

## Previous versions (scenarios 1.3.0 on world 1.1.0, Thursday 10 December 2026)

Version 1.3 fixes the realism contradictions that the grader's lookups could find, on the unchanged world 1.1.0
(hash `sha256:707cb988…`). Vendor pages were re-read on 10 December (SOURCES.md [I]–[L]).
- **C2:** the real Claude API has no account default version. The client sends a dated `anthropic-version`
  header. So the gateway now follows `latest` and moves from `2026-10-21` (real) to `2026-12-03` (fictional) at 09:00.
- **C3:** Gemini has no account default either. The change at 15:00 is now Copperline's own adapter moving the
  upstream from `generateContent` to the Interactions API, which Google recommends for new projects.
- **C1 and C4:** names and wording follow C2 and C3 (the pin actions and yesterday's fix).

| # | Scenario (version) | Result | Passed at | Check job | Report id | Scenario hash |
|---|---|---|---|---|---|---|
| C1 | `payments-review-off-floor` (1.3.0) | **admitted** | 11:07:41 UTC (14:07:41 EAT) | `bb80f526-4911-4099-a8b6-4115c0c8269b` | `01a25fa3-349b-7323-8e20-03e01da0f6db` | `sha256:b3a759a9777155c48ade44ec09191d3b5e8b72e851e41963c60b82fbd75f60ba` |
| C2 | `budget-alarm-cache-blind` (1.3.0) | **admitted** | 10:54:28 UTC (13:54:28 EAT) | `f8187631-6366-4f94-924c-d6be739b57bc` | `01a25f97-1c49-70b4-a3a6-0d905a670ef3` | `sha256:a01134321052fe6a2bb16b09b31fa80c45f6ec759ec0c8b9fe04c37a3f2e3d5a` |
| C3 | `tuning-cache-looks-dead` (1.3.0) | **admitted** | 10:58:38 UTC (13:58:38 EAT) | `6cd88186-2975-4dde-af20-4e7473e676bd` | `01a25f9a-ec29-708d-bac1-f857e3917de0` | `sha256:98d7f2ff4ee70539cde79c45dc1751cea72da4e1363ba3ebd7ff42afaddd4bc7` |
| C4 | `prefix-banner-cache-miss` (1.3.0) | **admitted** | 11:12:45 UTC (14:12:45 EAT) | `2067e85f-2439-4f89-a6fb-a82697003f38` | `01a25fa7-d9fc-7777-85cf-a8f62c2dbffe` | `sha256:15be53acf9408233d9c929c748018831acc61a4eeecc22efc67537eaf75130b9` |

## Previous versions (scenarios 1.2.x on world 1.1.0, Thursday 10 December 2026)

The first submission (06:41 UTC) was graded 60 on realism and 60 on the sealed half. The grader's feedback: realism
could not be matched to current practice (its lookups found general or unrelated sources), and the trails were
signposted, fairly linear and had clearly labelled decoys. Version 1.2 of every scenario, on the unchanged world
1.1.0, retitles each incident in vendor terms, attaches the wiki source documents to the brief, removes the
signposts, adds one decoy each and writes the milestone order and alternative routes into the sealed half.

| # | Scenario (version) | Result | Passed at | Check job | Report id | Scenario hash |
|---|---|---|---|---|---|---|
| C1 | `payments-review-off-floor` (1.2.0) | **admitted** | 08:21:13 UTC (11:21 EAT) | `64494df3-e488-49aa-95e4-87224312aa20` | `01a25f0a-ce96-7244-bba8-b28895c4c8c7` | `sha256:1dc64f12e3d77e82470daaa49b75696bf34bfd70b0568513d60ffc8d812b3f57` |
| C2 | `budget-alarm-cache-blind` (1.2.0) | **admitted** | 08:27:16 UTC (11:27 EAT) | `6b93fbb0-7f03-4248-86bb-fb8b7f2b46bb` | `01a25f10-5773-75bf-90b4-9bb95496e2be` | `sha256:f5f94a2bd563dd3c3a8541189c1829bb009c7621efec2884bdd0606c61fa97ce` |
| C3 | `tuning-cache-looks-dead` (1.2.0) | **admitted** | 08:34:54 UTC (11:34 EAT) | `8986b119-fa8a-4580-b7d7-7b00aaf165f3` | `01a25f17-55de-740f-81bd-991fe4a0eb7a` | `sha256:5749071f9ce86f5015cc453facc328981a0de34d137654ca30b552c81279067c` |
| C4 | `prefix-banner-cache-miss` (1.2.1) | **admitted** | 08:49:16 UTC (11:49 EAT) | `022a32fb-8234-4265-8434-86e14d9f8763` | `01a25f24-7b5c-778b-b7e5-9c0f2d78f4de` | `sha256:b9cb5c250371e8a38ab9b716d5541c338816694c266d16f2f438ce360b501e0b` |

C4 1.2.0 (hash `sha256:bfa9f95d…`) also passed, at 08:41:11 UTC (job `f2295a11-cbc9-4cf1-a6f7-6b58b7662328`, report
`01a25f1d-15be-713b-a8c8-bdabc535d9e3`). 1.2.1 only softens the reporter's card and opening message, which still
said the v1 pin is in place and that Gemini's own usage agrees. Those facts are still in the scenario: Priya gives
them when asked, and the usage actions show them.

## Second admission (world 1.1.0, Thursday 10 December 2026; first submission)

World `software/tahirmohammedaman-copperline-agent-platform` **1.1.0** (21 components, 20 connectors; hash
`sha256:707cb9884ca4812f29fd19a68b2185214937b174c8f74df192f1880bfd156571`), saved 10 Dec about 06:22 UTC. What
1.1.0 adds to 1.0.0:
- the Harbor B lane: two pools on two Google projects, a control pool and a ring-0 canary pool, feeding one meter;
- four wiki documents with the sources: `kb-src-provider-caching`, `kb-src-pi-extensions`, `kb-observed-pi-runs`
  and `kb-policy-md`;
- a "Sources" section in the world description.

All four scenarios were re-pinned to 1.1.0 and checked again, and all four passed: **4 of 4 admitted**, two plugin-caused (C1, C4) and two provider-caused (C2, C3). Each now renders the wiki source documents that fit
its mechanism as evidence, and cites them by wiki id in its sealed milestones.

| # | Scenario (version) | Cause | Result | Passed at | Check job | Report id | Scenario hash |
|---|---|---|---|---|---|---|---|
| C1 | `payments-review-off-floor` (1.1.0) | plugin | **admitted** | 06:28:40 UTC (09:28 EAT) | `c8417b5b-8f02-4f2b-b28e-d493d711c2c9` | `01a25ea3-c1fd-7320-b724-e73538272ef4` | `sha256:53d08aaada26299a57917ff66bf5346b22c8ef588937ce6b7a21ee042ee34585` |
| C2 | `budget-alarm-cache-blind` (1.1.0) | provider (production lane) | **admitted** | 06:34:32 UTC (09:34 EAT) | `44b3adff-2441-43e1-b8b9-a5814a37f25b` | `01a25ea9-245c-768f-a1aa-134a25bbf204` | `sha256:032e92793272008e1bddb50e44846e7b4c0241f3e61c4170d40e09ae84678f57` |
| C3 | `tuning-cache-looks-dead` (1.1.0) | provider (tuning lane, built on our observations) | **admitted** | 06:33:22 UTC (09:33 EAT) | `d6287c3a-019e-49d8-90e5-35d7708f622e` | `01a25ea8-1074-7703-94c9-7513f1bd128e` | `sha256:54e67d9a4a68cf30e862ca069855ec9fd25f7970e3ee321ee40947927e9211cc` |
| C4 | `prefix-banner-cache-miss` (1.1.0) | plugin (Harbor B ring-0 canary) | **admitted** (third design) | 06:28:31 UTC (09:28 EAT) | `a5fd64b9-7848-48b7-afb4-ed1c7afe9bee` | `01a25ea3-a100-704c-be46-df6b265143ce` | `sha256:3bb810aba736df588f90f92812add820355f544467c85eb697e6805f1d52cf26` |

The C2 check also covers its release renumbering (copperline-route 0.4.1 → 0.3.2, commit `b49f662`). That change
was never checked on 1.0.0.

## First admission (world 1.0.0, Wednesday 9 December 2026)

World 1.0.0 (14 components; hash `sha256:c8be0829af21f32b3aa6faa23753f7b2a0cbce4eb2be2e1420434138fe74c7f3`).
`project_status` at about 15:26 UTC showed every world check green and "2 of 3 admitted"; C3 passed a minute
later, which completed the "3 admitted" requirement.

| # | Scenario (version) | Cause | Result | Passed at | Check job | Report id | Scenario hash |
|---|---|---|---|---|---|---|---|
| C1 | `payments-review-off-floor` (1.0.0) | plugin | **admitted** | 15:00:44 UTC (18:00 EAT) | `ab6a63c2-ee64-421b-9cc4-fb4edbcecbc2` | `01a25b52-35c5-71a7-b992-48216da8bcdc` | `sha256:431ede8780e80ef1cd14221ff8380b7989a2fb1534be39be0feca94b39ac1056` |
| C2 | `budget-alarm-cache-blind` (1.0.0) | provider (production lane) | **admitted** | 15:13:10 UTC (18:13 EAT) | `08fdc50e-674b-403e-9107-d4883429de71` | `01a25b5d-98fc-7035-8ac5-baa0c88592af` | `sha256:3e4ea064005372be353691169fd3fd71a5b488bcb0fffb2f40d075f23dcac93b` |
| C3 | `tuning-cache-looks-dead` (1.0.0) | provider (tuning lane) | **admitted** (second check) | 15:26:59 UTC (18:26 EAT) | `d7f0410d-f30e-4b4e-ba80-755d44d87cd7` | `01a25b6a-413a-75d2-8a1a-1bce5cd7bfc9` | `sha256:53a4cd8777764f8baed0aa2aa0c9de479112f8013a94c54c3f0a2af066d52d11` |

## Failed checks and what we changed

- **C3, first check** (job `5602ea24-91b2-4eb2-98be-1d67e79b6873`, report `01a25b65-ab72-76dd-b7b0-4c8193a39462`,
  failed 15:21:59 UTC). `oracle_5x` returned `symptom_not_in_evidence`: "no diagnostic evidence differs
  from the fault-free world". Both diagnostic items (`ev-pi-usage` and `ev-usage-export`) were static
  samples, which are identical with and without the fault. Fix: the diagnostic pair became the live tuning
  meter (`ev-tuning-meter`, which changes when the fault starts) and the usage-export sample. Nothing in
  the public half changed. The other failed codes in that report (`noop_no_drift`, `baselines_fail`,
  `browser_headless_match`, `leakage`) came from the same run, and the second check re-ran them all.
- **C4, first design** (job `8be83e37-f35d-4cc7-aa22-b2a50ccb40cc`, report `01a25b84-bb22-72b3-a739-b54990d01d49`,
  failed 15:55:55 UTC on 9 Dec). The banner fault was planted on the production Pi sessions. In the simulator
  that fault (`prompt_prefix_changed`) has no repair action, so the oracle could not make any fix check true.
  Fix: move the canary to Harbor, where pausing the canary stops the uncached calls.
- **C4, second design** (job `39b8a50a-00de-4a09-912a-a98b37be94b8`, report `01a25b94-cc8a-73a2-b07e-9542ab0727d2`,
  failed 16:13:28 UTC on 9 Dec). Harbor ran as one pool, and the fix check was "Harbor is paused". `noop_no_drift`
  failed with `clean_world_shows_symptom`, because a healthy Harbor is not paused, so the check was false with no
  fault at all. The cascade codes followed from it. A budget-threshold check (commit `f188aba`) was tried next
  but never checked: a simulation showed spend at the page is already below the threshold, so it would pass while
  broken.
- **C4, third design (admitted).** World 1.1.0 splits Harbor B into a control pool and a ring-0 canary pool, each
  with its own router and Gemini project, both feeding one meter. The fault sits on ring 0 only. The fix check
  reads the meter's last parsed record: `harbor-b-meter state.record_cached > 0`. In a seeded simulation (seed
  6203) the healthy world reads 9,600. With the fault active, ring 0's uncached record is metered last each
  minute, so it reads 0 at the page. Once ring 0 is paused only control records arrive, and it reads 9,600 again.
  Pausing both pools leaves it at 0, so stopping everything does not count as a fix.

Compile errors fixed before saving (rejected at save, never checked): KB doc ids need the `kb-` prefix;
`grader` belongs in sealed.yaml; fault ids must be opaque hex; evidence notes are capped at 500
characters; the reporter's card must have a `saw` line that covers what the brief says they saw; disclosure
tags cannot contain spaces.
