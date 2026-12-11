# Does a model change made during an agent run take effect at the next LLM call? (observed 2026-12-11)

**Label: observed.** These are our own runs: Pi 1.8.0 (`localhost/trp2-pi:1.8.0`) in podman, Gemini
key 2 and NVIDIA NIM key 1, 16:11 UTC.

Method: `midrun_setmodel.ts` calls `pi.setModel(nemotron-3.5-lightning)` from the first `turn_end`
handler. That is in the middle of the agent run: the first response's tool call has run and the
next LLM call has not started. The run starts on `google/gemini-3.8-flash`, with a task that needs
several tool calls (read, fix, check). `midrun.jsonl` logs every `turn_end`, `model_select` and
assistant response.

Result: **yes, from the very next call.**
- 16:11:31.222: call 1 served by `google/gemini-3.8-flash` (one tool call)
- 16:11:31.247: `setModel` returned true; `model_select` fired, source `set`
- 16:11:32.736: call 2 served by `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`, as was every
  later call (13 in total); the bug was fixed (`return a + b`)

The plugin does not use `setModel` for routing. It uses Pi's virtual-model `route()`, which Pi calls
before every request. That path was tested the same way in
`../20261211T154831Z-midturn-switch-probe/`: the new model serves the call at which the router
switches. One limit: a switch *to* Gemini fails after another model has made tool calls in the turn
(HTTP 400, thought signatures). The direction tested here, Gemini to Nemotron, works.
