# Groq gpt-oss-20b: warm, switch and idle (Pi 1.8.0, tuning lane)

Run: 2026-12-09 15:01–15:08 UTC (Pi run) and 15:10–15:11 UTC (raw calls). Image `localhost/trp2-pi:1.8.0`
(node:22-bookworm-slim, pinned by digest, `@earendil-works/pi-coding-agent@1.8.0`). Free-tier keys:
Pi run on key index 1, raw calls on key index 2. Driver: `plugin/observe/cache_probe.py` (Pi RPC mode,
`-nt -ne -nc --offline --no-session`, `--thinking off`). Raw calls: `plugin/observe/raw_usage_probe.sh`.
Files: `calls.jsonl` (one line per assistant `message_end`), `events.jsonl`, `run.json`,
`raw-groq/raw_usage.jsonl`. No key values appear in any file (grep for key prefixes: 0 hits).

## What we did
1. Fixed system prefix `workspace/prefix.md` (a made-up engineering handbook, 10,189 bytes, about
   3.1k tokens), passed with `--append-system-prompt`. Short questions, 30 s minimum gap between calls.
2. Steps: prompt ×3 on `openai/gpt-oss-20b` → `set_model` to `openai/gpt-oss-120b` → prompt →
   `set_model` back to 20b → prompt → idle 300 s → prompt.
3. Bypassing Pi: three identical direct `chat/completions` calls to gpt-oss-20b, 20 s apart, same
   prefix (2,809 prompt tokens as counted by Groq), keeping the whole `usage` object.

## Observed
| step | model | input | cacheRead | output | Pi cost (USD) |
|---|---|---|---|---|---|
| 00 prompt | gpt-oss-20b | 3,162 | 0 | 21 | 0.000545 |
| 01 prompt (+31 s) | gpt-oss-20b | 3,195 | 0 | 25 | 0.000552 |
| 02 prompt (+31 s) | gpt-oss-20b | 3,234 | 0 | 21 | 0.000557 |
| 04 after switch | gpt-oss-120b | 3,226 | 0 | 47 | 0.001098 |
| 06 after switch back | gpt-oss-20b | 3,310 | 0 | 22 | 0.000571 |
| 08 after 300 s idle | gpt-oss-20b | 3,343 | 0 | 22 | 0.000576 |

- **Pi reported `cacheRead: 0` on every call**, including three back-to-back calls on an identical
  prefix 31 s apart.
- **The provider reported no cache either.** The three raw responses had `prompt_tokens: 2809` and
  `completion_tokens_details.reasoning_tokens`, and **no `prompt_tokens_details` field at all** (no
  `cached_tokens`, not even 0). So this is not Pi failing to map a field: on this key, model and prefix,
  Groq returned no cached-token count.
- `set_model` succeeded both ways; the next call was served by the requested model (`message.model`
  matched).
- Pi computes cost from its own catalog, not from the provider: every `usage.cost` carries
  `totalFromProvider: false`. The 120b cost (0.00109795) matches Pi's catalog prices for
  openai/gpt-oss-120b ($0.33 input, $0.71 output per Mtok) to the last digit.
- Latency 0.56–1.9 s per call.

## Documented (not verified here)
- Groq's prompt-caching page (console.groq.com/docs/prompt-caching, read 2026-12-09) describes caching
  on gpt-oss models with a 50% discount on cached input, a lifetime of up to 2 hours without use, and
  hits reported in `usage.prompt_tokens_details.cached_tokens`.

## Not known
- Why no cache was reported. It could be a minimum prefix length above about 2.8k–3.3k tokens, the
  free tier, routing across hosts, or the feature not being enabled on this account. We did not test
  longer prefixes or a paid key. Until it is explained, the policy treats Groq stay-vs-switch as cold
  (`route-policy.json` keeps the documented TTL but notes the observation).
- What happens with tools or thinking turned on (we ran `--thinking off`, no tools).

## What it means for the plugin
The estimator must take "warm" from the provider-reported cached count, never from the documentation:
on this lane, the documentation would have called every repeat call warm and priced a stay at a 50%
discount that never happened.
