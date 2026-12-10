# Findings: copperline-route v0.1 inside Pi 1.8.0 (Gemini free tier, key index 1)

Run: 2026-12-09 15:25:54–15:32:31 UTC. Pi 1.8.0 in the pinned container (`localhost/trp2-pi:1.8.0`),
running in RPC mode with the plugin loaded via `-e /work/plugin/extension/copperline-route.ts`.
Provider: `tuning`, with Gemini and Groq keys from slot 1. Raw files: `calls.jsonl` (one line per assistant
message_end), `events.jsonl` (the full RPC event stream), and `workspace/route-decisions.jsonl` (the plugin's own
records).

**Observed** means it was seen in this run's files. **Documented** means it comes from a vendor or Pi doc
(see `interim/SOURCES.md`).

## What was observed

| step | prompt (abridged) | plugin decision | model served | input / cached / output | notes |
|---|---|---|---|---|---|
| 00 | Summarize the handbook on retries | stay (already on the policy model) | gemini-3.1-flash-lite | 7,696 / 0 / 7 | |
| 01 | Review payments/refunds.py | **switch** → gemini-3.8-flash; `setModel` returned true | gemini-3.8-flash | 503, then 7,720 / 0 / 6 | Pi auto-retried after "high demand" |
| 02 | Fix a typo in docs/README.md | policy said groq/gpt-oss-20b; plugin **stayed** (saving below threshold) | gemini-3.8-flash | 503, 503, then 7,749 / 0 / 4 | two automatic retries |
| 04 | Review auth/session.ts | stay (already on the policy model) | gemini-3.8-flash | 2,077 / **5,705** / 6 | first implicit cache hit, about 2 min after the previous call |

1. **`setModel` works from `before_agent_start`.**
   - Observed: it returned `true`, and `ctx.model` showed the new model at once.
   - Observed: the very next provider request went to it (`served_matches_request: true`).
   - Observed: Pi emitted `model_select {source: "set"}`.
2. **Gemini's implicit cache is real but not reliable.**
   - Observed: three calls with the same ~5.9k-token system prefix reported 0 cached.
   - Observed: the fourth reported 5,705 cached tokens (73% of the prompt).
   - Observed: the raw `usageMetadata.cachedContentTokenCount` on that call was 5,705, the same number Pi reported as `cacheRead`.
   - Documented: implicit caching is "best effort" with no guaranteed hit (Gemini caching doc [C]).
3. **Gemini 3.8 Flash returned 503 "high demand" three times in seven minutes.**
   - Observed: each time Pi retried by itself (`auto_retry_start` with attempt n of 3, delay 2 s then 4 s), and every retry succeeded.
   - Observed: each failed attempt still emits an assistant `message_end`, with zero usage and `stopReason: "error"`.
4. **`/route` works over RPC.**
   - Observed: the command came back as an `extension_ui_request` notify event, and the prompt response was `disposition: "handled"`.
   - Observed: no model call was made for it.

## Bugs this run exposed in plugin v0.1 (all fixed in v0.2.0)

| bug | evidence in this run | fix in v0.2.0 |
|---|---|---|
| The first `message_end` (the 503) finalised the decision record, so the retry's usage was lost | step 01 record shows 0/0/0 | one `kind:"call"` record per attempt, with `call_index` and `used_for_estimates` |
| The 503's zero usage became the "last call" for the next estimate (prefix 0) | step 02 estimate: stay $0.00045, switch $0.000102 on a 7.7k prompt | only successful calls feed `lastOk` and the cache ledger |
| Path regex kept the trailing full stop | `paths: ["auth/session.ts."]` | trailing punctuation stripped; a unit test covers it |
| "Warm" was judged by TTL alone | step 02 `stay_warm: true` right after a 0-cached call | `cacheEvidence()`: warm only if the provider recently *reported* cached tokens on that model |
| `why` text did not say which side was cheaper | step 02 "stay is cheaper or saving below threshold" | separate texts for "switch saves", "would save only … below threshold", "stay is cheaper by …" |

## What this means for the router

- A switch decision is cheap to execute: `setModel` is synchronous enough to take effect before the call.
- The price of a switch depends on cache state, and that state cannot be predicted from TTLs; it has to come
  from what the provider actually reported.
- Provider 5xx errors are common on the free tier. Each one produces an extra `message_end` that a naive
  plugin will mis-account.
