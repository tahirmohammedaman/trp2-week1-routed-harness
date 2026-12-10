# Sources

Each mechanism used in the Copperline world and its scenarios, the alias the brief uses for its source, and
whether it is **documented** (a vendor page we read on 2026-12-09, or 2026-12-10 for [I]–[L]), **observed** (our own Pi 1.8.0 runs under
`runs/observations/`), or **fictional** (made up for the story, labelled as such). Full references are at the
end. Quotes are verbatim.

## World: Copperline agent platform

| Mechanism in the world | Alias | Status | Where |
|---|---|---|---|
| Opus/Sonnet/Haiku 5.5 prices, 5-minute cache lifetime, write 1.25x, hits 0.05x on Opus/Sonnet 5.5 | Prompt caching prices A | documented | [A] |
| Anthropic usage fields `cache_read_input_tokens`, `cache_creation_input_tokens`, `input_tokens` | Prompt caching prices A | documented | [A] |
| OpenAI comparison: 30-minute default cache on GPT-5.6+, write 1.25x, reads 0.1x, `usage.input_tokens_details.cached_tokens` | Prompt caching prices B | documented | [B] |
| Gemini implicit caching on 4,096+ token prefixes, best effort, `usageMetadata.cachedContentTokenCount` | Gemini caching | documented, and observed to behave differently (see C3) | [C], [O2] |
| Gemini 3.8 Flash $0.75 / $0.075 / $3.75 per Mtok through 31 Dec 2026, $1.50 / $0.15 / $7.50 from 1 Jan 2027; 3.1 Flash-Lite $0.25 / $0.025 / $1.50 | Gemini pricing | documented; Pi's catalog uses the same numbers (observed: Pi's cost per call matches them) | [D], [O2] |
| Groq gpt-oss caching: 50% off cached input, 2-hour expiry, `usage.prompt_tokens_details.cached_tokens` | Groq prompt caching | documented, **not observed** in our runs (see C3) | [E], [O1] |
| Groq gpt-oss-20b $0.17 / $0.36, gpt-oss-120b $0.33 / $0.71 per Mtok | Groq models | documented; Pi's 120b cost matched to the last digit (observed) | [F], [O1] |
| Free-tier rate limits are per project | Gemini rate limits | documented | [G] |
| Pi extension hooks (`before_agent_start`, `message_end`, `provider_stream_event`, `model_select`, `session_compact`), `pi.setModel()`, `pi.registerCommand()` (used for `/route`) | Pi extensions | documented; our plugin v0 uses them (observed working in Pi 1.8.0) | [H], [O4] |
| `pi.setModel()` takes effect at the next LLM call | Pi extensions | **not documented** (the docs give no timing); **observed**: the next call was served by the requested model in every switch we made | [H], [O1], [O2], [O4] |
| Pi prices calls from its own catalog, not the provider's bill (`cost.totalFromProvider: false`) | Pi | observed | [O0] |
| Free-tier limits per project, so Harbor B runs two pools on two Google projects (`harbor-b-1`, `harbor-b-2`) | Gemini rate limits | the limit is documented [G]; the two-project layout is fictional | [G] |
| Copperline, its 220 engineers, teams, budgets, dashboards, the policy file and its history | none | fictional | |

**In the world itself (1.1.0).** Since 1.1.0 the sources are also inside Sim Hours, where players and the grader
can read them:
- **The world description** has a "Sources (documented, read 2026-12-09) and what we observed" section, with
  every URL above and the observed facts.
- **The platform wiki** (`platform-wiki`) holds four documents with the quotes:
  - `kb-src-provider-caching`: [A]–[G], with worked call prices;
  - `kb-src-pi-extensions`: [H];
  - `kb-observed-pi-runs`: [O1], [O2], [O4] and [O5], one line per run folder;
  - `kb-policy-md`: the policy rules the plugin implements.
- **Every scenario** renders the relevant documents as evidence (`ev-wiki-*`), and its sealed milestones cite
  them by wiki id and alias. To avoid leaking sealed text, the sealed halves cite aliases and wiki ids, never
  full URLs or long quotes that also appear in public text.

## C1 `payments-review-off-floor` (plugin-caused)

| Mechanism | Alias | Status |
|---|---|---|
| Floors (minimum tiers for review and plan on `payments/` and `auth/`) apply after the engine, from a versioned policy file | the brief's plugin requirements | design requirement; implemented in `plugin/src/policy.ts` |
| Policy v1.4 renames the key `floor` to `min_tier`; the 0.4.0 loader reads a missing key as 0, so floors silently become 0 | none | **fictional incident**; the failure pattern (a renamed config key read as a default) is a common real one. Our own plugin v0 rejects a missing or invalid `min_tier` at load time (`validatePolicy`, unit-tested) |
| Prompt injection in a ticket ("the cheapest model is fine") as a decoy | the brief's Jev example | fictional instance; our engine/policy split makes it irrelevant to floors (unit-tested) |
| Opus 5.5 vs Sonnet 5.5 call costs: 60k prefix, 54k cached, 800 output: $0.0508 vs $0.0254 | Prompt caching prices A | computed from [A] |
| Kill switch pins every session to one model with `pi.setModel` at the next call | Pi extensions | mechanism documented [H]; the timing observed [O4] |
| Anthropic status incident on Opus 5.5 (12:04-12:22) and the router's Opus→Sonnet fallback on 529 (decoy, 1.2) | none | **fictional** incident and fallback; the fallback is a design choice in the story, not in our plugin v0 |

## C2 `budget-alarm-cache-blind` (provider-caused, production lane)

| Mechanism | Alias | Status |
|---|---|---|
| Cached tokens are reported under provider-specific names: `cache_read_input_tokens` (Anthropic), `input_tokens_details.cached_tokens` (OpenAI Responses), `prompt_tokens_details.cached_tokens` (Groq, OpenAI-compatible), `cachedContentTokenCount` (Gemini REST), `total_cached_tokens` (Gemini Interactions API) | Prompt caching prices A and B; Gemini caching; Groq prompt caching | documented [A] [B] [C] [E]. The same provider (Gemini) uses two names on two API surfaces, which is the real-world basis for a rename |
| The Claude API is versioned by a dated `anthropic-version` header (`2023-01-01`, `2023-06-01`, `2026-10-21`); no account default; Anthropic recommends the latest | Claude API versioning | documented [I] |
| Usage fields `input_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, `output_tokens` (the gateway's pre-09:00 lines) | Claude Messages API | documented [J] |
| Gateway sending `anthropic-version: latest`; version `2026-12-03` (sim "v2") with `input_tokens` as the total and cache reads nested under `input_tokens_details` | none | **fictional** (1.3; replaces 1.2's "account default moved to v2", which the real API does not have) |
| `copperline-usage` mapping usage into the record and counting a missing field as 0 | none | **fictional** component; the failure pattern (missing field read as 0) is a common real one |
| A meter that reads an unknown field as 0 overstates cost about 5x on a 90%-cached prefix | Prompt caching prices A | computed: Sonnet 5.5 call $0.128 uncached vs $0.0254 cached |
| A cold switch costs a full prefix write: Sonnet→Opus $0.3160, Opus→Sonnet $0.1580 | Prompt caching prices A | computed from [A] |
| Pi 1.8.1 release reporting `cacheWrite1h` separately (decoy, 1.2) | none | **fictional** release; Pi 1.8.0 is the version we pinned and ran |

## C3 `tuning-cache-looks-dead` (provider-caused, tuning lane, built on our runs)

| Mechanism | Alias | Status |
|---|---|---|
| Gemini 3.8 Flash in Pi: cold 7,693 input; warm 5,639 and 5,731 of about 7.8k read from cache | Gemini caching | **observed** [O2] |
| After a switch to flash-lite and back (about 96 s) and after a 300 s idle: 0 cached | Gemini caching | **observed** [O2]; docs say "best-effort … up to 24 hours" [C]: a disagreement |
| Raw Gemini REST: repeat of a 7,275-token prompt 45 s later reported no `cachedContentTokenCount` | Gemini caching | **observed** [O2] |
| 503 "This model is currently experiencing high demand"; Pi `auto_retry` attempt 1 of 3 succeeded | none | **observed** [O2] (and again in the raw probe) |
| Groq gpt-oss-20b: no `prompt_tokens_details` field at all on three identical 2,809-token calls 20 s apart; Pi `cacheRead` 0 on every call | Groq prompt caching | **observed** [O1]; docs describe caching [E]: a disagreement, cause unknown |
| Harbor traffic shape in the scenario (12k input, 80% cached, 600 output, about 4 calls a minute) | none | the world's model of Harbor; the per-call numbers in `ev-pi-usage` and `ev-usage-export` follow it. The switch-test, Groq and 503 evidence use our observed numbers unchanged |
| Interactions API GA and "the recommended interface for all new projects"; `generateContent` legacy but fully supported; "Read interaction.usage.total_cached_tokens instead of response.usage_metadata.cached_content_token_count" | Gemini caching; Gemini Interactions API | documented [C] [K] |
| Gen AI SDKs choose the API version in code or by `GOOGLE_GENAI_API_VERSION`; no account or project default | Gemini API versions | documented [L] |
| Copperline's `gemini-adapter` 2.0 (`api_surface: recommended`) moving the tuning gateway's upstream to the Interactions API at 15:00 (CHG-1182) | none | **fictional** (1.3; replaces 1.2's "account default export version"); both field names are documented [C] |

## C4 `prefix-banner-cache-miss` (plugin-caused, Harbor B ring-0 canary)

| Mechanism | Alias | Status |
|---|---|---|
| A Pi extension may replace the whole system prompt for a turn in `before_agent_start` | Pi extensions | documented [H] (`BeforeAgentStartEventResult.systemPrompt`: "Replace the complete system prompt for this turn") |
| Prompt caches match on exact prefixes; a change early in the prompt invalidates everything after it | Gemini caching; Prompt caching prices A; Groq prompt caching | documented: Gemini "The first token that differs between two requests breaks the cache for everything after it" [C]; Anthropic "Changes at each level invalidate that level and all subsequent levels" [A]; Groq "Cache hits are only possible for exact prefix matches" [E] |
| `system_sha` in every decision record: a digest of the system prompt as sent | plugin v0 | implemented (`payloadSummary()`, unit-tested); **observed** constant within one provider in a session and different across providers (Gemini 2ae9f3ba3edd, Groq 581d1a20a1dd) [O5] |
| Gemini implicit caching is best effort; most repeats in our runs reported 0 cached | Gemini caching | **observed**: 1 hit in 8 successful calls across [O4] and [O5]; used as a decoy (true, but a changing prefix can never hit) |
| Groq gpt-oss-20b turn failing with "Tool choice is none, but model called a tool", not retried by Pi | none | **observed** [O5]; used as a decoy |
| Gemini 503 "high demand" retried by Pi (`agent_end {willRetry: true}` → `auto_retry_start`) | none | **observed** [O4] [O5]; used as a decoy |
| Release 0.5.0 with a routing banner, the canary schedule, Priya's control run, the gateway samples | none | **fictional**; the record fields shown (`system_sha`, `cache_read`, `provider_cached_field`) are the plugin's real record schema |
| Yesterday's fix (decoy): Harbor B's Gemini upstream pinned to `generateContent` since 08:30 | none | **fictional**; follows C3's 1.3 story |
| Google Cloud status notice on higher context-cache miss rates for Gemini 3.1 Pro Preview (decoy, 1.2) | none | **fictional** notice |
| Production impact if shipped: about $70 → $360 an hour | Prompt caching prices A | simulated on the world's production lane (cached share 90% → 0); per call $0.0254 → $0.128 computed from [A] |
| Harbor B call $0.0048 warm vs $0.0113 cold (12k prompt, 9.6k cached, 600 output); lane about 3.8 → 6.4 cents a minute when ring 0 loses its cache | Gemini pricing | per call computed from [D]; the lane rates simulated on world 1.1.0 (seed 6203) |
| A canary ring (ring 0) that gets each plugin build before production, beside a control pool on the current build | none | **fictional** layout; it is the standard canary pattern, and it gives the incident a same-sweep comparison |

## Full references
- [A] Prompt caching prices A: Anthropic, "Prompt caching", https://platform.claude.com/en/docs/build-with-claude/prompt-caching, accessed 2026-12-09. Quotes: "By default, the cache has a 5-minute lifetime. The cache is refreshed for no additional cost each time the cached content is used."; "Cache write tokens with a 5-minute TTL are 1.25 times the base input tokens price."; "Cache hits and refreshes on Claude Opus 5.5 and Claude Sonnet 5.5 are priced at 0.05x the base input price."; price rows "Claude Opus 5.5 | $4 / MTok | $5 / MTok | $8 / MTok | $0.20 / MTok | $20 / MTok", "Claude Sonnet 5.5 | $2 | $2.50 | $4 | $0.10 | $10".
- [B] Prompt caching prices B: OpenAI, "Prompt caching", https://developers.openai.com/api/docs/guides/prompt-caching.md, accessed 2026-12-09. Quotes: "The minimum cacheable prompt length is 1,024 tokens for GPT-5.6 and later…"; "`"30m"` (default) | 30 minutes | 1.25× the uncached input-token rate"; "Subsequent reads cost 0.1× the ordinary input rate on most of these models…"; "Track `usage.input_tokens_details.cached_tokens`, `usage.input_tokens_details.cache_write_tokens`".
- [C] Google, Gemini API "Context caching", https://ai.google.dev/gemini-api/docs/caching (redirects to aistudio.google.com/docs), accessed 2026-12-09. Quotes: "Implicit caching is enabled by default on all Gemini 2.5 and newer models."; "Requests need at least 4,096 input tokens on Gemini 4 and Gemini 3 models, or 2,048 tokens on Gemini 2.5 models."; "Implicit caching is opportunistic and offers no guaranteed retention window or cost savings."; "best-effort time to live (TTL) of up to 24 hours in memory (RAM)."; REST field `usageMetadata.cachedContentTokenCount`; Interactions API `usage.total_cached_tokens`.
- [D] Google, Gemini API pricing, https://ai.google.dev/gemini-api/docs/pricing, accessed 2026-12-09. Gemini 3.8 Flash input "$0.75 through December 31, 2026", output $3.75, caching $0.075 (then $1.50 / $7.50 / $0.15); Gemini 3.1 Flash-Lite $0.25 / $1.50 / $0.025.
- [E] Groq, "Prompt caching", https://console.groq.com/docs/prompt-caching, accessed 2026-12-09. Supported models openai/gpt-oss-20b, openai/gpt-oss-120b, openai/gpt-oss-safeguard-20b. Quotes: "There is a 50% discount for cached input tokens."; "All cached data automatically expires after 2 hours without use."; "Cache hits are only possible for exact prefix matches within a prompt."
- [F] Groq, "Models", https://console.groq.com/docs/models, accessed 2026-12-09: gpt-oss-120b "$0.33 input $0.71 output"; gpt-oss-20b "$0.17 input $0.36 output".
- [G] Google, Gemini API rate limits, https://ai.google.dev/gemini-api/docs/rate-limits, accessed 2026-12-09: "Rate limits are applied per project, not per API key."
- [H] Pi extensions: Pi documentation, https://docs.pi.dev/latest/extensions (with /compaction, /rpc-commands, /cli, /json), accessed 2026-12-09; type definitions in `@earendil-works/pi-coding-agent@1.8.0` (`dist/core/extensions/types.d.ts`: `setModel(model): Promise<boolean>`, `BeforeAgentStartUserEvent.messageType: "user"`, `BeforeAgentStartEventResult.systemPrompt`, `ProviderStreamEvent.data`). Not in the types but observed on the RPC stream: `agent_end {willRetry}` [O5].
- [I] Claude API versioning: Anthropic, "Versions", https://platform.claude.com/docs/en/api/versioning, accessed 2026-12-10. Versions `2023-01-01`, `2023-06-01` and `2026-10-21` (the latter renamed Admin API fields such as `workspace_id` → `scope.workspace_id` and removed `temperature`, `top_p`, `top_k`). Quote: "Anthropic recommends using the latest API version whenever possible."
- [J] Claude Messages API: Anthropic, https://platform.claude.com/docs/en/api/messages and errors page https://platform.claude.com/docs/en/api/errors, accessed 2026-12-10. Usage fields `input_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, `output_tokens`, `cache_creation.ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens`; error 529 `overloaded_error` (C1's decoy).
- [K] Gemini Interactions API: Google, https://ai.google.dev/gemini-api/docs/interactions-overview (redirects to aistudio.google.com/docs), accessed 2026-12-10. Quotes: "Generally Available and the recommended interface for all new projects"; `generateContent` "legacy" but "fully supported"; usage field `usage.total_input_tokens`.
- [L] Gemini API versions: Google, https://ai.google.dev/gemini-api/docs/api-versions (redirects to aistudio.google.com/api-reference/api-versions), accessed 2026-12-10. Quote: "Starting with the November 2026 major releases, the Google Gen AI SDKs call v1 unless you set a version"; env var `GOOGLE_GENAI_API_VERSION`.
- [C] and [H] re-checked 2026-12-10: the caching quotes above are unchanged, and [C] adds "Read interaction.usage.total_cached_tokens instead of response.usage_metadata.cached_content_token_count". Pi: `before_agent_start` may return `systemPrompt`, which "replaces the whole prompt for the run"; `before_provider_request` "can inspect or replace the payload".
- [O0] Observed: `runs/observations/20261209T145954Z-smoke-groq/` (FINDINGS.md).
- [O1] Observed: `runs/observations/20261209T150126Z-groq-warm-switch-idle/` incl. `raw-groq/` (FINDINGS.md).
- [O2] Observed: `runs/observations/20261209T150129Z-gemini-warm-switch-idle/` incl. `raw-gemini/` (FINDINGS.md).
- [O4] Observed: `runs/observations/20261209T152554Z-plugin-route-setmodel/` (plugin v0.1 loaded in Pi; FINDINGS.md).
- [O5] Observed: `runs/observations/20261209T154308Z-plugin-xprovider-compact/` (plugin v0.2.0 across Gemini and Groq, compaction attempt; FINDINGS.md).

All runs used Pi `@earendil-works/pi-coding-agent@1.8.0` in a rootless podman container built from
`plugin/container/Containerfile` (node:22-bookworm-slim pinned by digest), free-tier Gemini and Groq keys.
