# Memo: should Copperline turn on model routing?

To: VP of Engineering, Copperline · From: Tahir Mohammedaman · 12 Dec 2026 · Policy 1.0.0

## Recommendation

**Do not turn routing on by default yet.** Keep engineers on the pinned strong model (configuration
A). Routing can be offered as an opt-in trial after one fix: the two signals that keep it on the
strong model need to be counted over recent calls (KNOWN_GAPS.md gap 24). Then rerun the held-out
tasks before deciding again. On our five held-out tasks, routing passed the same tasks as the
pinned model and did not make the passed tasks cheaper.

## What routing saved and cost on these tasks

These figures come from RESULTS.md, with one run per configuration per task. Costs are reference
prices; we actually spent $0 on free tiers.

| | Passed | Reference cost, all 5 tasks | Cost on the 2 tasks A and Best passed | Cost per passed task |
|---|---|---|---|---|
| A: strong model pinned (Step 5) | 2/5 | $6.69 | $1.39 | $3.35 |
| B: cheap model pinned (Lightning) | 1/5 | $1.11 | n/a | $1.11 |
| Best: routed (policy 1.0.0) | 2/5 | $3.86 | $1.66 (19% more than A) | $1.93 |

- **Saved:** $2.83 overall (42%). Almost all of it came on the three tasks nobody passed, where
  Best made fewer calls. Our runs cannot tell whether routing caused that, or chance and A's one
  long timeout on pyinfra.
- **Cost:** on the tasks that matter, the ones it solved, routing cost more. It ran 93.9% of its
  calls on the strong model anyway, and its switches added overhead without lowering the bill.
- **Quality:** no change. It passed the same 2 of 5. The cheap model alone passed only 1 of 5.
  Two of its failures ended on a rate limit, not on its own work (gap 23).
- **Limits of the evidence:** five tasks, one run each, three configurations sharing one free API
  key (KNOWN_GAPS.md gaps 10 and 11). No result here generalises beyond these tasks.

## What an engineer will see

- **Normally, nothing.** Routing chooses the model before each LLM call and never edits the
  conversation.
- **`/route`** explains the last decisions in plain words: which model ran, which policy rule
  chose it, and what staying would have cost compared with switching.
- **`/route receipt`** shows the calls, switches and reference cost per model so far. The same
  receipt is written when the task ends.
- **Each decision is logged** as one line in `route-decisions.jsonl`. These are the `traces/` files
  in this repository.
- **A switch** shows up as a slower first call on the new model, because it reads the conversation
  without a warm cache. On these tasks that cost $0.004 to $0.05 for the 3 calls after the switch
  (RESULTS.md, "Switch estimates").
- **Floors.** Work under `payments/` or `auth/` always runs on the strong model, whatever the
  engine says. No held-out task touched those paths, so this is shown by tests only.

## How to turn it off

- **In a running session:** type `/route off`. From the next LLM call on, every call is pinned to
  configuration A's model. `/route on` turns it back on.
- **For a job or a whole team:** set `ROUTE=off` in the environment.
- **To remove it:** uninstall the extension. Pi then runs its own model setting unchanged.
