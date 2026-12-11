# Hosted decision models on Cloudflare Workers AI through Pi 1.8.0 (observed 2026-12-11)

**Label: observed.** These are our own runs: Pi 1.8.0 in podman, one Cloudflare API token
(Workers AI Read + Edit, created 11 Dec, expires 18 Dec), free plan, 15:56–16:05 UTC.
`jev_probe.ts` makes one `ctx.modelRegistry.classify()` call at session start with a fixed
two-choice question (cheap or strong) about a failing-test task.

| Classifier (Pi catalog, provider cloudflare-workers-ai) | Result | Latency | Usage |
|---|---|---|---|
| `typesafe/jev` | **HTTP 402**: "Insufficient unified billing credits ... AI Gateway" (code 2021) | 19.9 s | none |
| `@cf/cloudflare/clef-flash` | strong, p = 0.94 (model confidence 0.76) | 0.48 s | 193 input tokens |
| `@cf/cloudflare/clef` | strong, p = 0.98 (model confidence 0.91) | 0.78 s | 193 input tokens |

What this means:
- The free Workers AI allowance covers Cloudflare's own models (Clef). Jev is a third-party
  "provider model" on Cloudflare and is billed through unified billing credits, so a free
  account cannot use it.
- The plugin's LLM engine is called `classifier`. Its default model is `@cf/cloudflare/clef`,
  set in `plugin/engines/classifier.json`. It uses the same `classify()` API and question format
  that Jev would use.
- Reference price from Pi 1.8.0's catalog: Clef $0.24 per Mtok input. This is reported as router
  overhead in the receipt. Our actual spend is $0.
