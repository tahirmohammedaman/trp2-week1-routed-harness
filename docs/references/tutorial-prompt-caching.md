# Slide text: prompt-caching-tutorial-1.pptx

Extracted verbatim from the tutors' deck (Week 1 technical tutorial; shared in #all-resources, 10 Dec 2026). Downloaded by Tahir; text extracted 11 Dec 2026. Paths such as plugin/src/estimator.ts refer to the tutors' own demo repo, not ours.

## Slide 1

- Prompt Caching and
- Model Switching
- Week 1 Technical Tutorial
- December 9th, 2026

## Slide 2

- Content
- Cache Inside one call, and across calls
- Three kinds of cache: which one we built
- What breaks the cache
- Why a cheaper model can cost more
- A real switch, measured
- When switching is free
- Effort or switch?
- Checking estimates against the bill
- Demo and exercise

## Slide 3

- Objective
- By the end you can explain:
- Why the second call of a conversation is much cheaper than the first
- why switching to a cheaper model can make the next call more expensive
- How to check a cost estimate against what the provider billed
- The two models in every example
- Strong model: GPT-6.2 Sol (via OpenRouter)      Cheap model: Claude Haiku 5.5 (via Anthropic)

## Slide 4

- Inside One Call
- A model reads your whole conversation, then writes its answer token by token.
- Your conversation
- the input tokens
- 1. Read it all
- builds a short-term memory
- 2. Write the answer
- reuses that memory
- That memory is the KV cache. It lives inside the provider; our code never touches it.
- A coding agent re-sends the whole conversation on every call, so reading is most of the cost.
- Reading is called prefill; writing is called decode. Background from the provider docs; we did not build this.

## Slide 5

- The Prompt Cache
- If the next call starts with the same text, re-reading it is far cheaper.
- Call 1
- conversation: written to cache (+25%)
- Call 2
- same conversation: re-read (cheap)
- new text
- 1/20
- re-read price, strong model
- On the strong model, writing to the cache costs 1.25× the input price; re-reading costs 0.05×.
- The provider stores it and bills it. We only read the bill: cacheWrite and cacheRead.
- Prices: prices/prices.yaml:15 (strong), prices/prices.yaml:44 (cheap)

## Slide 6

- Three Things Called Cache
- The provider caches. Our plugin only tracks that cache to decide when to switch.
- KV cache
- Prompt cache
- Our cache tracker
- What it is
- The model's memory while it reads one call
- The provider keeps that memory between calls
- A note: how much each model has cached, and when
- Where it lives
- Provider's GPU, one call only
- Provider, 5 to 30+ minutes
- Our plugin, the whole run
- Who runs it
- Provider
- Provider; we pay for writes and re-reads
- Us: this is what we built
- What we did
- Nothing: background only
- Read cacheWrite and cacheRead from each response
- Price staying vs switching before each call
- Tracker: plugin/src/estimator.ts:35 · Stay vs switch: plugin/src/estimator.ts:91 · Our plugin sends no cache instructions

## Slide 7

- What Breaks the Cache
- The cache needs an identical beginning. Any of these resets it to zero.
- Time passes
- Strong model keeps it 30+ minutes; cheap model 5 minutes (renewed on each use)
- The conversation is shortened
- Pi's compaction rewrites the history, so every model starts again
- Something early changes
- System prompt, tool list, the model, or the strong model's effort setting
- The prompt is too short
- Under 1,024 tokens (strong) or 512 (cheap): never cached, full price
- Real case: a 436-token call to the strong model, 0 cached, full price · runs/smoke/2026-12-08_subtask-pi-live

## Slide 8

- Two Price Lists
- Re-reading from the cache is the cheapest token on both models.
- Price per 1M tokens
- Strong model
- Cheap model
- New input
- $2.00
- $0.10
- Re-read from cache
- $0.10
- $0.01
- Write into cache
- $2.50
- $0.125
- Output (the answer)
- $10.00
- $0.50
- 20×
- strong model: new input vs re-read
- Checked 7 Dec 2026 against the provider pages · prices/prices.yaml

## Slide 9

- Each Model, Its Own Cache
- Switching keeps the old model's cache, but the new model starts empty.
- Call 1
- Strong model
- first time
- 0 re-read
- $0.0030
- Call 2
- Cheap model
- first time
- 0 re-read
- $0.0003
- Call 3
- Strong model
- back again
- 1,095 re-read
- $0.0006
- Call 4
- Cheap model
- back again
- 2,445 re-read
- $0.00005
- Call 3 cost 81% less than call 1: the strong model found its cache.
- The same text counted 1,095 tokens on the strong model and 2,445 on the cheap one.
- Evidence: runs/smoke/2026-12-07T20-45-00Z_midrun-switch/alternate · Our tracker: plugin/src/estimator.ts:35

## Slide 10

- Cheaper Model, Dearer Call
- Switching to a model 5× cheaper can make the next call 5× more expensive.
- The brief's example: a 60,000-token conversation, already cached on the expensive model.
- Stay
- 3,000 units: re-read at 0.05×
- Switch
- 15,000 units: write all 60,000 at 1.25 × 1/5
- The switch only pays off if the calls after it save more than the extra 12,000.
- Code: plugin/src/estimator.ts:91 stayVsSwitch · Test: plugin/test/estimator.test.ts:11 checks these numbers

## Slide 11

- A Real Switch, Measured
- After the switch, each call was about 10× cheaper than staying.
- Switched at call 7
- Call 7: empty cache, 17,284 tokens written: $0.0024
- Calls 8–10: re-read ~17,000 each: ~$0.0003
- Task passed for $0.038 vs $0.049 on the strong model alone
- One task: not yet proof
- Evidence: runs/smoke/2026-12-08T09-43-25Z_routed-pi-ASPP__pelita-875/…/routed/decisions.jsonl

## Slide 12

- When Switching Is Free
- If the cache is already empty, switching models costs nothing extra.
- After a pause
- Longer than the cache lasts: 30+ min (strong), 5 min (cheap)
- After compaction
- The history was rewritten, so no model has it cached
- At a sub-task
- A fresh conversation: every model starts empty
- Measured: in our sub-task run, both child calls started with 0 cached tokens.
- Built and tested, but not yet measured after a real pause or compaction.
- Evidence: runs/smoke/2026-12-08_subtask-pi-live · Code: plugin/src/estimator.ts:35 · Rule T1 in POLICY.md

## Slide 13

- Effort or Switch?
- Raising effort wiped the strong model's cache, not the cheap model's.
- Strong model, no change
- $0.00047
- Strong model, effort raised
- $0.00309  cache lost
- Cheap model, effort raised
- $0.00007  cache kept
- Why: Pi sends the strong model's effort in the request settings, the cheap model's as a later message.
- Evidence: runs/smoke/2026-12-07T20-45-00Z_midrun-switch/effort, effort-haiku · Rule E1: policy/policy.yaml:66

## Slide 14

- Effort Rules by Provider
- Each provider handles an effort change differently.
- Provider
- Changing effort the usual way
- How to keep the cache
- OpenAI
- Top-level effort change breaks reuse
- Append a configuration_update item
- Anthropic
- Thinking changes invalidate it; effort changes can
- Send the new effort as a message in the conversation
- Gemini
- Thinking level is part of the prefix: cache lost
- No documented way; price it like a switch
- Router logs configuration_update: plugin/src/index.ts:362 · Pi never sent one; Gemini is not in our pool

## Slide 15

- Read the Usage Report
- Every response says how many tokens were new, re-read, written and generated.
- Usage field
- Meaning
- Strong model, call 3
- input
- new tokens, full price
- 3
- cacheRead
- re-read from cache, cheap
- 1,095
- cacheWrite
- added to the cache, +25%
- 80
- output
- tokens in the answer
- 25
- Count tokens with each model's own tokenizer: our shortcut guess was 39% too high on one call.
- Code reads these fields: plugin/src/conversation.ts:76

## Slide 16

- Check the Estimate
- Check every estimate against what the provider reports and bills.
- 1  Estimate
- the router's guess, before the call
- 2  Reported usage
- the tokens the provider says it used
- 3  Bill
- what you actually pay
- Our price list × reported usage = the provider's bill: $0.1121419, exact, over 19 calls.
- The router's estimates were off by $0.0002 per call on average; most of the gap is answer length.
- Test: eval/tests/test_prices.py:43 · Each decision stores its error: plugin/src/index.ts:389

## Slide 17

- What to Remember
- Price the next call, not the price list.
- 1
- A cached conversation is cheap to re-read; a new model must write it all first.
- 2
- Switch when the cache is already cold: after a pause, after compaction, at a sub-task.
- 3
- Effort changes can cost as much as a switch, depending on the provider.
- 4
- Check every estimate against reported usage and the bill.
- Savings claims come only from the held-out A/B/Best runs, not from one task.

## Slide 18

- Demo
- Replay of saved runs: no model is called
- eval/checks/midrun_report.py

## Slide 19

- Exercise: Price One Call
- In pairs, 10 minutes: work out what call 7 cost from its reported usage.
- Cheap model, call 7
- Tokens
- Price per 1M
- New input
- 2
- $0.10
- Re-read from cache
- 0
- $0.01
- Written to cache
- 17,284
- $0.125
- Output
- 487
- $0.50
- Questions
- 1. What did it cost?
- 2. The router guessed $0.0031. Why the gap?
- 3. Why was nothing re-read?
- Log: runs/smoke/2026-12-08T09-43-25Z_routed-pi-ASPP__pelita-875/…/routed/decisions.jsonl line 9

## Slide 20

- References
- OpenAI prompt caching
- Anthropic prompt caching
- Anthropic thinking and caching
- Gemini context caching
- Presenter script: docs/tutorial-script.md
- Claim-by-claim evidence: docs/prompt-caching-evidence.md

## Slide 21

- Thank you

