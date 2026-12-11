# Known gaps

Every gap we know of, grouped by where it bites. "Observed" means our own runs (files named);
"documented" means a source with URL and access date.

## Routing behaviour

1. **Once a task has stepped down, it cannot step back up to Gemini in the main loop.** Gemini 3.8
   Flash rejects a turn that contains another model's tool calls (HTTP 400, missing thought
   signature). This is observed in `runs/observations/20261211T154831Z-midturn-switch-probe/`. The
   router refuses such a switch (`no_switch:thought_signature`), so a step-down is one-way within a
   task. After a refused step-up, the only way back to the strong model is a `route_subtask`, which
   runs on Gemini with a written spec. Whether the agent calls that tool is up to the model; nothing
   forces it.
2. **A floor can be left unmet.** If a sensitive path (`payments/`, `auth/`) first appears after the
   task has stepped down to Nemotron, the floor asks for Gemini, and the thought-signature rule
   refuses the switch. The record shows `floor_blocked: true`. That is the one case where a call runs
   below its floor. Policy rc.4 makes it less likely: a task steps down only after the strong model
   has made its first edit. It is still possible.
3. **Failover off Gemini is permanent within a task.** After Pi's last retry (3 consecutive 503s or
   429s), the router moves the call to Nemotron, and by gap 1 it cannot come back.
4. **The `signals` engine's weights were set by hand**, from 2 tuning tasks, not fitted. Its
   thresholds (2 failed commands, 3 edits to one file, 8 calls without progress) are guesses checked
   only against those runs.
5. **Step-down pays only through prices.** The estimate compares stay and switch over 3 calls using
   reference prices. It does not model a change in pass rate. A cheap model that fails the task costs
   more than any saving, and the estimate cannot see that.

## Measurement and accounting

6. **Prices are reference prices from secondary sources, and actual spend is $0.** We read Gemini
   3.8 Flash's price on apidog and eesel, not on Google's own pricing page. Nemotron 3.5 Lightning's
   is the highest of four third-party listings. NIM publishes no cache-read price, so ours is derived
   (Fireworks' ratio). All are checked 2026-12-11 and listed in the policy file under `price_source`.
   Both providers were free tiers, so every dollar figure is reported usage × these prices. The tutor
   ruling of 11 Dec allows this (`docs/references/slack-2026-12-11.md`).
7. **The receipt's "pinned to A" figure is an estimate, labelled ESTIMATE.** It reprices Best's own
   token counts at Gemini's prices. A real run pinned to A would have taken a different path. The
   measured comparison is config A in RESULTS.md.
8. **The classifier engine's overhead is not in Harbor's token totals.** Its calls to Cloudflare go
   through `modelRegistry.classify()`, outside Pi's session messages. The receipt adds it as
   `router_overhead`, pricing input tokens only at Clef's catalog $0.24/Mtok; output tokens are not
   priced. The held-out Best runs used the `signals` engine, which has no LLM calls and no overhead.
9. **Sub-task usage is counted, but at cost 0 in Pi's own field.** `route_subtask` returns the child
   Pi's summed usage on the tool result, so Harbor's token totals include it. Our receipt prices it
   from the policy, keeping the child's cached and uncached split.
10. **One run per configuration per task.** There are no repeats, so no variance estimate. A
    pass/fail difference on one task can be luck. Gemini returned 503 "high demand" during our runs,
    and that alone can change an outcome.
11. **Rate limits were shared.** B and Best use the same NIM key, and some Best runs overlapped B
    runs. NIM returned 429 twice in the Best smoke run
    (`~/trp/harbor-jobs/Best-20261211T163349Z-smoke-tune`). A and Best used different Gemini keys
    (1 and 2). We do not know whether those keys are in different Google projects, which matters
    because limits apply per project.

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
14. **The hermes-webui oracle timed out before the uv mirror existed** (`EnvironmentStartTimeoutError`
    at 1800 s). It was not rerun before the held-out runs.
15. **Compaction has unit tests only.** On `session_compact`, the plugin clears its cache ledger and
    writes a `compact` record. We have not seen a compaction in a Harbor run.
16. **Jev was not used.** Cloudflare returned HTTP 402 ("Insufficient unified billing credits") for
    `typesafe/jev` on a free account (`runs/observations/20261211T155644Z-decision-model-probe/`).
    The LLM engine uses Cloudflare's Clef through the same `classify()` interface instead.
17. **Not tested on Anthropic, OpenAI, Groq or OpenRouter in Harbor.** The pool is Gemini and NIM
    only. Usage-field handling for other providers comes from their docs and is covered by unit
    tests only.
18. **Gemini is paced to 5 requests per minute in every configuration.** The free tier allows 5
    per minute per project (observed quota id `GenerateRequestsPerMinutePerProjectPerModel-FreeTier`).
    Pi 1.8.0 does not retry Google's 429, because its text mentions "billing". So
    `harbor_agent/pacer/request-pacer.ts` makes Gemini requests wait until they are at least 13 s
    apart; it is loaded the same way in A, B and Best. The waits add to wall-clock time, so A and
    Best look slower than they would on a paid tier. RESULTS.md says whether its latency figures
    include the wait.
19. **Two first attempts were lost to infrastructure and rerun.** `scripts/results.py` states the
    rule and lists every attempt with its reason.
    - The first A job (`A-20261211T163943Z`, before the pacer) ended on the quota 429.
    - The first B job (`B-20261211T164013Z`) ended on DNS failures. The host's network was down from
      about 16:59 to 17:37 UTC, and it came back on a different Wi-Fi network (NetworkManager log).
      B's copier trial had made 76 calls when it lost the network.
    - The Best tuning trial in that window was lost the same way.
    - The rerun jobs started at about 17:42 UTC, with the pacer shared across containers (gap 18).
