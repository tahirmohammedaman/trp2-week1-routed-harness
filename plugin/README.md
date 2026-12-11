# plugin/: copperline-route for Pi 1.8.0

Install, run and credits are in the root `README.md`; the design is in `DESIGN.md`, and the rules in
plain words are in `POLICY.md`. This file maps the code.

| File | Role |
|---|---|
| `package.json` | Pi package manifest (`pi install ./plugin`) |
| `extension/copperline-route.ts` | the Pi extension: virtual model `copperline/auto` and its `route()` (called before every LLM call), records, receipt, `/route`, the `route_subtask` tool |
| `src/features.ts` | session features read from the messages Pi is about to send (failed commands, failing tests, edits per file, calls since progress, context size, which models made tool calls this turn) |
| `src/engine.ts` | the `RoutingEngine` interface and the engines `rules`, `signals` and `classifier` |
| `src/router.ts` | `decide()`: the policy rules in their fixed order, floors after the engine |
| `src/policy.ts` | policy types, `validatePolicy()`, floors, pricing of reported usage |
| `src/estimator.ts` | stay vs switch cost over the horizon, prompt cache counted |
| `src/records.ts` | cache ledger, raw cached-token fields per provider, payload digests |
| `src/receipt.ts` | the per-task receipt |
| `policy/route-policy.json` | the policy (tiers, prices with sources, floors, step-up, step-down, no-switch, ceilings, changelog) |
| `engines/*.json` | engine settings, separate from the policy |
| `container/` | the pinned Pi image, plus `run-pi.sh` for observation runs |
| `observe/` | the probes behind `runs/observations/*/FINDINGS.md` |
| `test/` | `core` (engines, router, policy, estimator, receipt), `records`, `extension` (a fake Pi replaying the observed event order) |

Records: `route-decisions.jsonl` holds one JSON object per line, of kind `plugin_loaded`,
`model_select`, `decision` (or `call` for a call the router did not route), `direct`, `subtask`,
`compact`, `route_toggle` or `receipt`. A `decision` record
holds the engine's input features and its advice, the rule that fired, every step the router took,
the stay and switch estimates, what the switch loses, the model that served the call, the usage the
provider reported, and its reference cost.
