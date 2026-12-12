# Known gaps

Every gap we know of, grouped by where it bites. "Observed" means our own runs (files named);
"documented" means a source with URL and access date.

## Routing behaviour

1. **The pool changed on the evening before the deadline.** Gemini 3.8 Flash was the strong model
   until policy rc.4. Its free tier allows 20 requests per day per project (observed), so Step 5
   preview on NIM replaced it in rc.5, with Tahir's agreement. Tuning for rc.5 was short: 2 tasks
   on one evening. The Gemini rules stay in the code and the tests (thought signatures,
   `floor_blocked`, strong sub-tasks), but no held-out run exercised them.
2. **With a Gemini pool, a floor can be left unmet** (rc.4 and earlier; not with the current pool).
   If `payments/` or `auth/` first appears after a step-down, the thought-signature rule refuses the
   switch back to Gemini. The record then shows `floor_blocked: true`. Step 5 and Lightning take back
   each other's turns (observed), so with the current pool floors are met in the main loop.
3. **Both models share one NIM key and one rate limit.** Failover moves a call to the other tier
   after Pi's last retry. That helps with a model's own overload (503) but not with the key's 40
   requests per minute. The pacer keeps all trials together under that limit, which makes them
   slower.
4. **The `signals` engine's weights were set by hand**, from 2 tuning tasks, not fitted. Its
   thresholds (2 failed commands, 3 edits to one file, 8 calls without progress) are guesses checked
   only against those runs.
5. **Step-down pays only through prices.** The estimate compares stay and switch over 3 calls using
   reference prices. It does not model a change in pass rate. A cheap model that fails the task costs
   more than any saving, and the estimate cannot see that.

## Measurement and accounting

6. **Prices are reference prices from secondary sources, and actual spend is $0.**
   - Step 5 preview's is StepFun's own list price ($1.00 in / $2.70 out), as reported by three
     secondary sources. For its cache read, sources disagree ($0.05 or $0.10), and we use $0.10.
   - Nemotron 3.5 Lightning's is the highest of four third-party listings. NIM publishes no
     cache-read price, so ours is derived from Fireworks' ratio.
   - Neither model is priced by NIM, which serves both free, so the reference prices are the
     model makers' or their resellers'. All are checked 2026-12-11 and listed in the policy file under `price_source`.
   Both providers were free tiers, so every dollar figure is reported usage × these prices. The tutor
   ruling of 11 Dec allows this (`docs/references/slack-2026-12-11.md`).
7. **The receipt's "pinned to A" figure is an estimate, labelled ESTIMATE.** It reprices Best's own
   token counts at A's model's prices (Step 5 preview). A real run pinned to A would have taken a different path. The
   measured comparison is config A in RESULTS.md.
8. **The classifier engine's overhead is not in Harbor's token totals.** Its calls to Cloudflare go
   through `modelRegistry.classify()`, outside Pi's session messages. The receipt adds it as
   `router_overhead`, pricing input tokens only at Clef's catalog $0.24/Mtok; output tokens are not
   priced. The held-out Best runs used the `signals` engine, which has no LLM calls and no overhead.
9. **Sub-task usage is counted, but at cost 0 in Pi's own field.** `route_subtask` returns the child
   Pi's summed usage on the tool result, so Harbor's token totals include it. Our receipt prices it
   from the policy, keeping the child's cached and uncached split.
10. **One run per configuration per task.** There are no repeats, so no variance estimate. A
    pass/fail difference on one task can be luck. Free endpoints were overloaded at times (Gemini 503
    "high demand", NIM 429), and that alone can change an outcome.
11. **A, B and Best ran at the same time on one NIM key.** The pacer spaces all NIM requests at least
    1.6 s apart, across every trial (gap 18). So one configuration's calls can wait for another's,
    and per-call latency and wall-clock time include those waits. That applies to all three
    configurations alike.

## Harness and environment

12. **Pi and uv come from local copies, not the internet.** GitHub downloads at about 12 KB/s here
    (observed: `runs/observations/20261211T162000Z-github-download-speed/`). So the adapter uploads
    node 22.23.5 and Pi 1.8.0 copied out of our pinned image, instead of Harbor's nvm and npm
    install. Task builds take uv 0.7.13 from a local mirror, with its checksum matched to GitHub's
    `.sha256`. The versions are identical; the install path is not Harbor's stock one.
13. **`sigma67__ytmusicapi-909_interface` cannot be passed here.** The reference solution itself
    scores 0: its tests call the live YouTube Music API and fail with `KeyError: 'auth'`
    (oracle job `oracle-heldout-20261211T153429Z`). All three configurations are expected to fail
    it for that reason.
14. **The first hermes-webui oracle run timed out in the image build** (`EnvironmentStartTimeoutError`
    at 1800 s, uv download from GitHub). Rerun with the uv mirror, the oracle scored 1
    (`runs/oracle/nesquena__hermes-webui-330_interface/oracle-hermes-20261211T195544Z`). So four of
    the five held-out tasks can be passed here, and ytmusicapi cannot (gap 13).
15. **Compaction has unit tests only.** On `session_compact`, the plugin clears its cache ledger and
    writes a `compact` record. We have not seen a compaction in a Harbor run. Until 12 Dec (commit
    a5eb768, after the held-out runs) the reset did not reach the stay/switch estimate, which still
    judged warmth from the time since the last call; now `estimate()` takes `cold_reason: "compaction"`
    and prices staying cold. No held-out run compacted, so no reported figure depends on either version.
16. **Jev was not used.** Cloudflare returned HTTP 402 ("Insufficient unified billing credits") for
    `typesafe/jev` on a free account (`runs/observations/20261211T155644Z-decision-model-probe/`).
    The LLM engine uses Cloudflare's Clef through the same `classify()` interface instead.
17. **Not tested on Anthropic, OpenAI, Groq or OpenRouter in Harbor.** The held-out pool is NIM
    only; Gemini was used in observations and early attempts. Usage-field handling for other providers comes from their docs and is covered by unit
    tests only.
18. **Requests are paced in every configuration.** Free tiers limit requests per minute per key or
    project, not per container:
    - NIM allows 40 per minute per key.
    - Gemini allows 5 per minute per project (observed quota id
      `GenerateRequestsPerMinutePerProjectPerModel-FreeTier`). Pi 1.8.0 does not retry Google's 429,
      because its text mentions "billing".

    `harbor_agent/pacer/request-pacer.ts` is loaded the same way in A, B and Best. It asks
    `scripts/pacer_server.py` on the host for a slot, so all concurrent trials share one spacing:
    NIM requests at least 1.6 s apart, Gemini requests at least 13 s apart. The waits add to
    wall-clock time. RESULTS.md says whether its latency figures include them.
19. **Several attempts ended for harness or infrastructure reasons and were rerun.**
    `scripts/results.py` states the rule and lists every attempt with its reason. All of them are
    kept in `runs/`.
    - `A-20261211T163943Z` used Gemini 3.8 Flash, the strong model before rc.5, and no pacer. It
      ended on the per-minute quota 429.
    - `B-20261211T164013Z` ended on DNS failures. The host's network was down from about 16:59 to
      17:37 UTC and came back on a different Wi-Fi network (NetworkManager log). B's copier trial had
      made 76 calls by then.
    - `A-20261211T174029Z` also used Gemini. We cancelled it when Gemini's daily cap of 20 requests
      showed up.
    - `B-20261211T173949Z` was cancelled by us at 3.4M input tokens on copier. Its compose overlay
      had replaced Harbor's own mounts, so we could not see logs during the run; Harbor still copied
      them out at the end.
    - Best tuning trials in the same windows were lost the same ways. Tuning runs are not in
      RESULTS.md.
    - The reported held-out runs: A with Step 5 and the B rerun,
      both with the pacer service (B from 19:30, A from 19:39).
20. **The estimator prices a switch back as cold, even when the target's cache is still warm.**
    It always prices the switch target's first call as the whole prefix uncached. Two observations
    contradict that:
    - **Switching back.** At call 10 of the rc.5 pelita tuning run, the switch back to Step 5 was
      estimated at $0.0244 over 3 calls (15,515 tokens uncached). The provider reported 2,183
      uncached and 14,272 cached tokens: Step 5 had served that prefix 3 calls earlier, and its
      cache was still warm.
    - **Across sessions.** NIM also seems to keep a shared prefix warm across sessions
      (`runs/observations/20261211T193000Z-nim-strong-model-and-switch-probe`).

    So switch estimates on NIM overstate the cost of returning to a recently used model. That
    biases the router towards staying, and it shows as drift between the estimate and the reported
    usage. A fix would treat a target that served this session within its cache lifetime as warm up
    to the prefix it last saw. We found this after freezing policy 1.0.0, so it is not in the
    held-out runs.
21. **GitHub downloads inside the task can stall the agent's own commands.** Some copier tests
    clone `https://github.com/copier-org/copier.git`. In the held-out B trial on copier, the agent
    ran `pytest tests/test_copy.py` at 19:42 UTC, and its bash call was still waiting on
    `git clone` 27 minutes later. From the host at 20:10 UTC, GitHub served code at about 6 KB/s,
    and a partial clone of copier did not finish in 60 s.
    - Pi's bash tool has no timeout of its own, so such a trial waits for Harbor's agent timeout
      (3000 s).
    - It can happen to any configuration, depending only on which tests the agent chooses to run.
    - We did not mirror GitHub for the task repositories. The copier trials of A, B and Best all ran
      without a mirror.
    - Each such stall is listed in FAILURES.md or RESULTS.md where it changed an outcome.
22. **A verifier hang, and a rule added after seeing it.** B's verifier on fusesoc ran for 3000 s
    and timed out. Rerun by hand on the same patch, it passed in 7 s
    (`runs/observations/20261211T212500Z-fusesoc-verifier-hang-repro`). We then added rule (d) to
    `scripts/results.py`: a verifier timeout ends an attempt for an infrastructure reason. We also
    reran B on fusesoc. Both attempts are listed. The rule was written after the fact, for this one
    case. It would apply to every configuration alike, but no other verifier timed out.
23. **Two of B's held-out trials ended on a NIM rate limit, and they count as failures.** B's
    hermes trial (5 LLM calls) and its ytmusicapi trial (385 calls) ended on HTTP 429 from NIM after
    Pi's 3 retries (`runs/B/<task>/B-20261211T193041Z/agent/pi/sessions/*.jsonl`, last assistant
    message). A, B and Best shared one NIM key at the same time (gap 11).
    - Rule (b) in `scripts/results.py` covers network errors and the Gemini quota 429, but not a
      NIM 429. Both trials therefore count as B failures.
    - We did not add a rule after the fact or rerun them.
    - ytmusicapi cannot be passed anyway (gap 13). On hermes, B's 0 may understate B: it made only
      5 calls.
    - The 429 depends on load, not on the model. A and Best could have hit it too; in their counted
      attempts they did not.
24. **The step-up signals rarely clear, so Best stays on the strong model.** `no_progress` counts
    calls since the last successful edit, so reading files and running tests count as no progress.
    `same_file_edited` counts edits to one file over the whole session, not over a recent window.
    Both come from `plugin/src/features.ts`.
    - Together they kept 93.9% of Best's held-out calls on Step 5 (FAILURES.md H1).
    - Every step-down was undone within 3 to 6 calls (H2).
    - We found this in the held-out traces, after policy 1.0.0 was frozen, so it is not fixed. A fix
      would count both signals over a window of recent calls.
25. **The held-out pool has two model vendors but only one serving provider.** Step 5 preview is
    StepFun's model and Nemotron 3.5 Lightning is NVIDIA's. Both were served through NVIDIA NIM,
    with one API endpoint and one key. The brief asks for at least two providers.
    - The price ratio rule holds: Step 5 costs 10x Lightning per uncached input token ($1.00 vs
      $0.10 per Mtok) and 10.8x per output token (`plugin/policy/route-policy.json`).
    - A second provider (Gemini) was in the pool until rc.4. Its free tier of 20 requests per day
      could not carry a held-out task (gap 1).
    - The routing code is provider-agnostic: models are named `provider/model`, and the usage fields
      for Google and OpenAI-style providers are covered by unit tests. Still, no held-out run
      switched across two serving providers, so cross-provider effects (separate caches and keys,
      Gemini's thought signatures) are untested there.
26. **The sub-task level was never used in a Harbor run.** `route_subtask` was offered to the agent
    in every Best tuning and held-out run, but no run called it (0 `route_subtask` tool calls in the
    session logs under `runs/tuning/*/Best-*` and `runs/Best`). The second routing level is covered
    by tests only: `buildSpec` (spec fields, the "all the context you get" line, the size cap) in
    `plugin/test/extension.test.ts`, and the `step_up_blocked` flag that sends sub-tasks to the strong
    tier in `plugin/test/core.test.ts` (the tool's tier choice itself has no test). We
    have no measurement of what a sub-task costs or whether its result helps.
