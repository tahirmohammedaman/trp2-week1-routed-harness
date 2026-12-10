# Smoke run: Pi 1.8.0 in podman with a Groq free-tier key

Run: 2026-12-09 14:59 UTC. Purpose: prove the container, the key hand-off (`plugin/container/run-pi.sh`,
a temporary chmod-600 env file under `$XDG_RUNTIME_DIR` with only `GROQ_API_KEY`) and Pi's JSON event
stream work before any measurement. Files: `events.jsonl`, `stderr.log`. No key values in any file.

## Observed
- One short prompt on `groq/openai/gpt-oss-20b` (default thinking `medium`) completed in 651 ms:
  `usage` = input 430, output 22, cacheRead 0, cacheWrite 0, reasoning 12, totalTokens 452.
- `usage.cost.total` 0.00008102 with `totalFromProvider: false`: Pi prices the call from its own model
  catalog rather than taking a cost from the provider.
- The container ran rootless (`--userns=keep-id`) with only the throwaway workspace and this run
  directory mounted; Pi's agent dir and HOME were inside the run directory.

## Documented (not verified here)
- Pi's `--mode json` emits one JSON object per agent event; `message_end` carries the normalised
  `usage` (Pi docs shipped in the 1.8.0 package).

## Not known
- Nothing about caching: the prompt was far below any caching minimum. See
  `../20261209T150126Z-groq-warm-switch-idle/FINDINGS.md`.
