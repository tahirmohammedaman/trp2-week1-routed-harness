# Findings: copperline-route v0.2.0 across Gemini and Groq, plus compaction (Pi 1.8.0)

Run: 2026-12-09 15:43:08–15:53:15 UTC. Setup:
- Pi 1.8.0 in the pinned container (`localhost/trp2-pi:1.8.0`), running in RPC mode.
- Plugin v0.2.0 loaded from `workspace/plugin`.
- Provider `tuning`, key slot 1 (Gemini and Groq free tiers).
- A ~4.5k-token handbook prefix.
- At least 65 s between prompts.

Steps: `p, p, switch:alt, p, p, compact, p, /route cache`. Raw files:
- `calls.jsonl`
- `events.jsonl`
- `workspace/route-decisions.jsonl`

**Observed** means it was seen in this run's files. **Documented** means it comes from a vendor or Pi doc
(`interim/SOURCES.md`).

## What was observed

| step | prompt (abridged) | plugin | served | input / cached / output | system_sha | has_thinking |
|---|---|---|---|---|---|---|
| 00 | Review payments/refunds.py | stay (on gemini-3.8-flash) | gemini-3.8-flash | 503, 503, then 5,896 / 0 / 209 | 2ae9f3ba3edd | false |
| 01 | Summarize the handbook on retries | **switch** → gemini-3.1-flash-lite, `setModel` true | flash-lite | 5,914 / 0 / 450 | 2ae9f3ba3edd | false |
| 02 | (harness) `set_model` → groq/openai/gpt-oss-20b | | | | | |
| 03 | Fix a typo in docs/README.md | stay (already on the policy model) | gpt-oss-20b | **error: "Tool choice is none, but model called a tool"** | **581d1a20a1dd** | false |
| 04 | Review auth/session.ts | **switch** → gemini-3.8-flash (floor), `setModel` true | gemini-3.8-flash | 503, then 6,225 / 0 / 315 | 2ae9f3ba3edd | **true** |
| 05 | (harness) compact | | | **"Nothing to compact (session too small)"** | | |
| 06 | What must logs never include? | **switch** → flash-lite | flash-lite | 6,029 / 0 / 296 | 2ae9f3ba3edd | true |
| 07 | `/route cache` | handled, no model call | | both Gemini models: "2 calls, 0 with cached input, evidence never" | | |

1. **A cross-provider switch changes the system prompt itself, not only the model.**
   - Observed: `system_sha` was 2ae9f3ba3edd for every Gemini request and 581d1a20a1dd for the Groq request. Same session, same handbook.
   - Observed: it went back to 2ae9f3ba3edd on the return to Gemini.
   - So no cached prefix can be carried across the switch. The plugin's estimator already prices the target's
     first call as a cold read.
   - Not checked: whether the system *text* differs or only its wire shape (`systemInstruction` versus a system
     message). The digest is taken over the extracted text, so the text very probably differs.
2. **The economy model failed outright after the switch.**
   - Observed: Groq gpt-oss-20b returned `Tool choice is none, but model called a tool`, with zero usage and `stopReason: "error"`.
   - Observed: Pi did **not** retry it (`agent_end {willRetry: false}`). Pi retries 5xx errors, not this one.
   - The user got no answer for that prompt. A cheap tier can cost a whole turn, not just quality.
3. **Thinking content reaches the request history after a switch.**
   - Observed: from step 04 on, the Gemini request history contains thinking or reasoning fields (`has_thinking: true`); before the Groq turn it did not.
   - The plugin records this but does not change it. A provider that rejects foreign reasoning blocks would fail here.
     That is a known risk to test before production, not something observed to fail.
4. **Gemini reported no cached tokens on any of the 4 successful calls** (prompts of 5.9–6.2k, 65–100 s apart).
   - The plugin's ledger therefore marked both Gemini models `never`, which makes the estimator price "stay" as
     cold. This is consistent with the 0-cached results in `20261209T150129Z-gemini-warm-switch-idle`.
   - One earlier hit did happen, 5,705 cached in `20261209T152554Z-plugin-route-setmodel`. So `never` means
     "not seen in this session", not "cannot cache".
5. **Gemini 503 "high demand" happened again** (3 of 7 Gemini attempts). Pi auto-retried every time and all retries succeeded.
6. **Manual compaction refused on a short session.**
   - Observed: `compaction_end {errorMessage: "Compaction failed: Nothing to compact (session too small)"}`.
   - Observed: no `session_compact` event fired, so the plugin wrote no `compact` record.
   - Compaction under a real long session is **not yet observed**.
7. **Pi ends the agent run between auto-retries.**
   - Observed order: `message_end (error)` → `agent_end {willRetry: true}` → `auto_retry_start` → `agent_start` → retry `message_end`.
   - There is no new `before_agent_start` in between.

## Bug this run exposed in plugin v0.2.0 (fixed in the extension after this run; policy file unchanged at 0.2.0)

- **Symptom:** v0.2.0 cleared the current decision on every `agent_end`. The retries in steps 00 and 04 were
  therefore recorded as `"call outside a routed prompt"`, with `decision_id: null`.
- **Fix:** keep the decision when `agent_end` carries `willRetry: true`. If the field is absent
  (`AgentEndEvent` in types.d.ts does not declare it), keep it when the last call of the decision failed.
- **Test:** `test/extension.test.ts` now replays the observed order. It fails on the old handler and passes on the new one.

## What this means for the router

- Switching across providers always resets the cache. Thinking blocks travel with the history. A weaker model
  can turn a cheap call into a failed turn that Pi does not retry. The policy should require a fallback (or a
  cooldown back to the previous model) after a non-retryable error on a downgraded tier.
- Cache "warmth" needs per-session evidence. Across the two plugin runs, 8 successful Gemini calls gave
  1 cache hit. Every one of them was inside the documented TTL, so a TTL-based estimator would have called 7 of the 8 "warm" wrongly.
