# Choosing a strong model after Gemini's free-tier daily cap (observed 2026-12-11, 17:40–19:40 UTC)

**Label: observed.** These are our own runs: Pi 1.8.0 (`localhost/trp2-pi:1.8.0`) in podman, NVIDIA NIM key 1.
Prices are **documented** (secondary sources, checked 2026-12-11; URLs in `plugin/policy/route-policy.json`).

## Why Gemini 3.8 Flash had to leave the pool

The first paced Best tuning trial (`~/trp/harbor-jobs/Best-20261211T174009Z-tune-rc4-paced`) ended on its first
call with HTTP 429. The response carried quotaId `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, quotaValue
**20**, and retryDelay 51548 s (until the 08:00 UTC reset). The per-minute cap of **5**
(`GenerateRequestsPerMinutePerProjectPerModel-FreeTier`) was observed earlier the same day. One SWE-rebench task takes
30–80 LLM calls, so a pinned-Gemini config A cannot finish 5 tasks on the free tier.

## Candidates on NIM (`nimprobe*/`)

Task: fix one bug in `calc.py` and run a check. Per-call `durationMs`, as Pi recorded it:

| Model (company) | Per call | Cached tokens reported | Result |
|---|---|---|---|
| minimaxai/minimax-m3.1-flash (MiniMax) | 1.6–7 s | yes | fixed; NIM 429s while 4 probes and a B trial shared the key |
| mistralai/mistral-large-4-1t-a52b (Mistral) | 1.7–77 s with contention; **25–99 s alone** (`nimprobe2/`) | yes | fixed; too slow for 50-minute tasks |
| z-ai/glm-5.3-flash (Zhipu) | 18–40 s | rarely | fixed |
| moonshotai/kimi-k3.1-pro (Moonshot) | first call timed out at 300 s | – | no result |
| nvidia/nemotron-3-ultra-550b-a55b (NVIDIA) | 2.2–4.4 s | no | fixed, stopped cleanly |
| stepfun-ai/step-5-preview (StepFun) | 1.2–17 s | yes | fixed; went on running checks until the 240 s cap |

Chosen with Tahir (11 Dec, ~19:40 UTC): **Step 5 preview** as the strong model (A, and Best's strong tier).
- It is fast and reports cached tokens.
- Its company (StepFun) differs from Lightning's (NVIDIA).
- Its reference price, $1.00 in / $2.70 out per Mtok on StepFun's own API, is about 10× Lightning's.
- Nemotron 3 Ultra was fast too, but it is NVIDIA's, like Lightning, and the brief asks for two providers.

## Mid-turn switches between Step 5 and Lightning (`step2nem/`, `nem2step/`)

Same probe as `../20261211T154831Z-midturn-switch-probe/` (`switch_probe.ts`): calls 0–1 on one model, the rest on
the other, inside one turn with tool calls. The task has two bugs and needs at least 4 tool calls.

- Step 5 → Lightning: 21 calls, no error, both bugs fixed.
- Lightning → Step 5: 6 calls, no error, both bugs fixed.

Both directions work, unlike Gemini, which rejects a turn containing another model's tool calls (HTTP 400). With
this pool, step-up is possible in the main loop.

## Unexpected: Step 5's first call after a switch read 1408 cached tokens

In `nem2step/`, Step 5 had served nothing in that session, yet its first call reported `cacheRead` 1408.
Earlier probes had run with the same system prompt and tools. So NIM's prompt cache appears to span sessions on
the same key: a shared prefix (system prompt and tool definitions) stays warm on the target model. That makes a
switch only partly cold. The estimator still prices the whole prefix as uncached on the target. It does not
assume cross-session warmth, because we have one observation of it and do not know the cache lifetime.
