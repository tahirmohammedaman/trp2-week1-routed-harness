# B's fusesoc patch passes; the 50-minute verifier timeout was not caused by it (observed 2026-12-11)

**Label: observed.**

In Harbor job `B-20261211T193041Z`, trial `olofk__fusesoc-776_interface__kLdXkVv`, the agent (Nemotron 3.5
Lightning) finished at 20:23:00 UTC. The verifier then ran from 20:23:02 to 21:13:02 and ended in
`VerifierTimeoutError` (3000 s) with no reward. On the same task the verifier took 3 s for A, 3 s for Best and 12 s
for the oracle (each trial's `result.json`, `verifier.started_at` / `finished_at`).

Reproduction, 21:25 UTC:
- start the image Harbor built for that trial (`localhost/olofk__fusesoc-776_interface__kldxkvv__env_main`);
- apply B's final `git diff` (`B-final-diff.patch`, copied from the last tool result in B's session file);
- run the task's own `tests/test.sh`, with the task's `tests/` mounted at `/tests`.

Result: **15 passed in 7.03 s, `SWE-rebench results: PASSED`, reward 1.** Without the patch, the same script fails
`test_find_cores_records_parse_errors`, as it should.

So the hang came from the trial's environment, not from the patch. We do not know its cause: the verifier's
output was not copied out after the timeout. From this point `scripts/results.py` counts a verifier timeout as an
infrastructure end, and B was rerun on fusesoc. We added that rule after seeing this case, and say so in
KNOWN_GAPS.md.
