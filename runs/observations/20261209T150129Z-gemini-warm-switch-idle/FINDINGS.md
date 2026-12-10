# Gemini 3.8 Flash: warm, switch and idle (Pi 1.8.0, tuning lane)

Run: 2026-12-09 15:01–15:18 UTC (Pi run, Gemini key index 1) and 15:21–15:22 UTC (raw calls, key index 2).
Image `localhost/trp2-pi:1.8.0` (node:22-bookworm-slim pinned by digest, `@earendil-works/pi-coding-agent@1.8.0`).
Driver: `plugin/observe/cache_probe.py --provider gemini --key 1 --model gemini-3.8-flash --alt-model
gemini-3.1-flash-lite --prefix-tokens 6000 --min-gap 15 --steps p,p,p,switch:alt,p,switch:main,p,idle:300,p`
(Pi RPC mode, `--provider google`, `-nt -ne -nc --offline --no-session`, `--thinking off`). Raw calls:
`plugin/observe/raw_usage_probe.sh gemini 2 gemini-3.8-flash workspace/prefix.md raw-gemini 3 20`.
Files: `calls.jsonl`, `events.jsonl` (includes Pi's `auto_retry_*` events), `run.json`,
`raw-gemini/raw_usage.jsonl`. No key values appear in any file (grep for key prefixes: 0 hits).

## Observed

Pi session (one session, same system prefix of about 24 KB of handbook text plus Pi's own system prompt):

| step (UTC end) | model | input (uncached) | cacheRead | output | note |
|---|---|---|---|---|---|
| 00 prompt (15:04:48) | gemini-3.8-flash | 7,693 | 0 | 76 | cold; 199 s wall time for a five-word answer |
| 01 prompt (15:05:04) | gemini-3.8-flash | 0 | 0 | 0 | **503** "This model is currently experiencing high demand…" |
| 01 retry (15:06:49) | gemini-3.8-flash | 2,138 | **5,639** | 64 | Pi `auto_retry_start` attempt 1 of 3, delay 2,000 ms; `auto_retry_end` success |
| 02 prompt (15:10:08) | gemini-3.8-flash | 2,120 | **5,731** | 50 | warm; 185 s wall time |
| 04 after `set_model` → flash-lite (15:10:26) | gemini-3.1-flash-lite | 7,731 | 0 | 231 | cold on the new model, as expected |
| 06 after `set_model` back (15:11:44) | gemini-3.8-flash | 7,927 | **0** | 47 | about 96 s after the last warm 3.8 call |
| 08 after 300 s idle (15:18:16) | gemini-3.8-flash | 7,981 | **0** | 65 | |

- Caching worked inside one model: about 73% of the prompt (5.6–5.7k of 7.8k tokens) was read from cache on
  the two warm calls. Pi's cost for a warm call was $0.0022 against $0.0061 cold (Pi catalog prices:
  $0.75 input, $0.075 cache read, $3.75 output per Mtok; Pi's cost matches them, `totalFromProvider: false`).
- **Switching away and back lost the cache**: the first 3.8 Flash call after a flash-lite detour of about
  96 s read 0 cached tokens, and so did the call after a further 300 s idle.
- `set_model` took effect at the next call both ways (`message.model` matched the requested model).
- Free-tier Gemini 3.8 Flash was slow and flaky today: 199 s and 185 s for tiny answers, one 503 that Pi
  retried by itself.
- **Raw REST calls (no Pi)**: two successful identical `generateContent` calls 45 s apart, 7,275 prompt
  tokens each, returned `usageMetadata` with `promptTokenCount`, `candidatesTokenCount`,
  `thoughtsTokenCount`, `promptTokensDetails` and `serviceTier: standard`, and **no
  `cachedContentTokenCount` field**: no implicit cache hit on the repeat. The call in between returned 503
  (high demand).

## Documented
- Gemini caching page (ai.google.dev/gemini-api/docs/caching, redirected to aistudio.google.com/docs, read
  2026-12-09): "Implicit caching is enabled by default on all Gemini 2.5 and newer models."; "Requests need at
  least 4,096 input tokens on Gemini 4 and Gemini 3 models"; "Implicit caching is opportunistic and offers no
  guaranteed retention window or cost savings."; "best-effort time to live (TTL) of up to 24 hours in memory";
  hits reported in `usageMetadata.cachedContentTokenCount`.

## Where documentation and observation disagree
- "Up to 24 hours" vs **0 cached after about 96 s** (after a model switch) and after a 300 s idle. "No guaranteed
  retention window" covers it, but nothing in the docs hints the window can be that short.
- In the Pi session the second identical-prefix call hit the cache; in the raw REST probe the repeat call
  45 s later did not. Same model and a similar prefix size (7.3k vs 7.8k tokens); different keys and
  minutes, and the raw request had no conversation history.

## Not known
- Whether the cache was evicted (high demand was visible all afternoon) or whether Pi serialised the history
  differently after the cross-model switch, which would break the prefix earlier. A same-model idle test
  without a switch and with less load would separate the two; we did not have time to repeat it.
- Whether thinking blocks from the flash-lite turn were dropped or re-encoded when switching back (the brief
  says Pi drops thinking blocks on a cross-provider switch; this was a same-provider switch, and we did not
  check the request payload).

## What it means for the plugin
- Price "stay" as warm only when the provider has recently **reported** cached tokens for this model in this
  session, and treat Gemini's TTL as short and unknown (the policy uses 300 s, marked "assumed", rather than
  the documented 24 h).
- A switch away and back costs two cold prefixes, not one: the estimator's horizon must include the switch
  back.
- Free-tier latency and 503s are noise for cost tuning; record them but do not let them drive routing.
