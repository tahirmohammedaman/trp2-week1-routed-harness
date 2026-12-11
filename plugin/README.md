# copperline-route v0

A Pi 1.8.0 extension that picks a model tier for each prompt. It switches models only when the switch is cheaper
once prompt-cache state is counted, and it writes one JSONL record for every provider call, so every decision can
be checked against the usage the provider actually reported.

It was built for the TRP2 Week 1 interim. The scenarios in `interim/world/` are about this plugin and the ways it
fails.

## How a prompt is routed

```
before_agent_start (prompt text)
  -> engine.classifyTask + RulesEngine        advice: tier 1-3, confidence, reasons     src/engine.ts
  -> policy.applyPolicy (floors AFTER engine) payments/ and auth/ review/plan >= tier 3 src/policy.ts
  -> estimator.estimate (stay vs switch)      cache warmth from provider evidence       src/estimator.ts
  -> pi.setModel(target) if the switch saves more than the threshold
message_end (each provider attempt, retries included)
  -> one {kind:"call"} record: decision, served model, usage, raw cached field, payload digest   src/records.ts
```

- **Policy is data, not code.** `policy/route-policy.json` holds tiers, models, prices, cache rules, floors and a
  changelog. `validatePolicy()` refuses a policy whose floor is missing or invalid. That refusal is the guard
  against C1's failure mode (a renamed key read as floor 0).
- **Floors are applied after the engine.** No engine output, and no injected text in a prompt, can take a floor
  path below its floor (unit tests in `test/core.test.ts`).
- **Warm only with evidence.**
  - A model counts as cache-warm only if the provider *reported* cached tokens on it recently (`cacheEvidence()`).
  - A model with two or more cacheable calls and no reported hit is priced cold.
  - The reason: our runs saw Groq report no cached field at all, and Gemini report 0 cached on most repeats within its documented TTL.
- **Failed attempts never feed estimates.**
  - A 503 attempt is recorded with `used_for_estimates: false`.
  - The retry is recorded as `call_index: 2` of the same decision.
  - Pi ends the agent run between attempts (`agent_end {willRetry: true}`); the plugin keeps the decision across that gap.
- **`system_sha` and `history_sha`** in every record are digests of what was actually sent. A changing `system_sha`
  inside one session means something rewrites the system prompt per call. That is C4's failure mode, and it
  silently disables prompt caching.

## Commands

- `/route` shows the last call's decision.
- `/route policy` shows the loaded policy version and floors.
- `/route cache` shows the cache ledger per model with its evidence (`reported`, `unconfirmed` or `never`).
- `/route reload` re-validates and reloads the policy. If the new policy is invalid, the old one stays loaded and you get a notice.

None of these call a model. Over RPC they come back as `extension_ui_request` notify events.

## Run the tests (no keys needed)

```sh
flatpak-spawn --host podman run --rm --userns=keep-id -v "$PWD/plugin":/plugin:Z,ro -w /plugin \
  --entrypoint node localhost/trp2-pi:1.8.0 \
  --test test/core.test.ts test/records.test.ts test/extension.test.ts
```

(Outside Fedora Silverblue, drop `flatpak-spawn --host`.) List the test files explicitly; `node --test test/` does
not resolve the directory. There are 18 tests:
- `core`: engine, policy, estimator;
- `records`: cache ledger, raw cached-field extraction per provider, payload digests;
- `extension`: a fake Pi replays the event order we observed, including the 503 → `agent_end {willRetry}` → retry sequence.

## Load it in Pi

```sh
# build the pinned image once
flatpak-spawn --host podman build -t localhost/trp2-pi:1.8.0 plugin/container
# observation run with the plugin loaded (keys come from the git-ignored repo-root .env; only the needed key enters the container)
python3 plugin/observe/cache_probe.py --provider tuning --key 1 --extension \
  --model google/gemini-3.8-flash --alt-model groq/openai/gpt-oss-20b \
  --prefix-tokens 4500 --min-gap 65 --steps p,p,switch:alt,p --name my-run
```

Each run writes `runs/observations/<UTC stamp>-<name>/`:
- `calls.jsonl`
- `events.jsonl` (the full RPC stream)
- `workspace/route-decisions.jsonl` (this plugin's records)

`run-pi.sh` copies only the key the run needs into a chmod-600 temp env file. It logs the key index, never the value.

Environment variables:
- `ROUTE_POLICY`: the policy file;
- `ROUTE_RECORDS`: the records file (default `<cwd>/route-decisions.jsonl`).

## What it does not do yet (v0)

- **No request-rate budget.** Pi's own retry handles 429/5xx.
- **No fallback after a non-retryable error on a downgraded tier.** We observed Groq gpt-oss-20b fail a turn with
  "Tool choice is none, but model called a tool", and Pi did not retry it.
- **Thinking and reasoning blocks are recorded, not stripped,** when history crosses providers.
- **Not tested on Anthropic or OpenAI.** We have no keys this week. Their usage field names are handled in
  `rawCachedFrom()` from the docs and covered by unit tests only.

The observed facts behind every rule above are in `runs/observations/*/FINDINGS.md`.
