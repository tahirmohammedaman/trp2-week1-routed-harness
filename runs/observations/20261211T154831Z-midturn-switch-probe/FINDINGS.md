# Mid-turn model switches in Pi 1.8.0 (observed 2026-12-11)

**Label: observed.** These are our own runs: Pi 1.8.0 (`localhost/trp2-pi:1.8.0`) in rootless podman,
using free keys (Gemini API key 1 and NVIDIA NIM key 1), between 15:40 and 15:55 UTC.

## Question
Pi can change the model between two LLM calls of one agent turn. One Harbor task is one turn: the
instruction is the only user message. Does such a change take effect at the next call, and does the
next provider accept the history?

## Method
`switch_probe.ts` registers a virtual model `probe/switch`. Its `route()` sends the first 2 calls to
`SWITCH_FROM` and every later call to `SWITCH_TO`. The task is the same in every run: list files,
read `calc.py`, fix `add`, then run a check. Each run's `switch-probe.jsonl` has one line per call
(served model, stop reason, error, usage). `pi-events.jsonl` is Pi's own `--mode json` output.

## Results
| Run | Switch at call 2 | Outcome |
|---|---|---|
| nem2gem | Nemotron 3.5 Lightning (NIM) -> Gemini 3.8 Flash | **HTTP 400**: "Function call is missing a thought_signature in functionCall parts". The turn ends; the bug is not fixed |
| gem2nem | Gemini 3.8 Flash -> Nemotron 3.5 Lightning | Works; fixed. Gemini first returned 3x 503 "high demand", then one 148 s call |
| nem2kimi | Nemotron -> Kimi K3.1 Pro (both NIM) | Works; fixed. Kimi took 20-40 s per call; NIM returned 2x 503 "queue max_wait_ms limit reached" |
| kimi2nem | Kimi -> Nemotron | Works; fixed |

`live-copperline-auto/` is a run of our plugin (`copperline/auto`, signals engine, policy
1.0.0-rc.1). It shows the same 400 at the plugin's first step-up, Nemotron -> Gemini.

## Why (from Pi's source)
`pi-ai/dist/api/google-shared.js` (Pi 1.8.0) keeps a tool call's `thoughtSignature` only when the
message came from the same provider and model (`resolveThoughtSignature(isSameProviderAndModel, ...)`).
Tool calls made by another model therefore go to Gemini without a signature. Gemini 3 validates
signatures on every function call of the current turn
(https://ai.google.dev/gemini-api/docs/thought-signatures, accessed 2026-12-11), so it rejects them.

## What we did with it
- A change of model takes effect at the next LLM call: every probe line shows the new model served
  at call 2 (requirement 9).
- Policy 1.0.0-rc.2 refuses a switch to Gemini once another model has made tool calls in the turn
  (rule `no_switch:thought_signature`). A refused step-up sends `route_subtask` to Gemini instead:
  a fresh context holds no foreign tool calls.
- We do not use Google's documented dummy signature: that would mean rewriting the request
  outside a sub-task.
- NIM reported cached input on repeated prefixes (`cacheRead` 2112 in `live-copperline-auto`), so
  the policy no longer prices Nemotron as never cached.
