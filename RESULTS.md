# Results

<!-- results.py: begin generated -->
Held-out ids: 5 (HELDOUT.md). Reference prices: plugin/policy/route-policy.json (policy 1.0.0). Actual spend: $0 for every configuration (free tiers).

| Config | Passed | Cost per passed task | Total cost: uncached input / cached input / output | Cache hit rate | Median latency per LLM call | Median wall-clock per task | Switches | LLM calls |
|---|---|---|---|---|---|---|---|---|
| A | 2/5 | $3.3470 | $6.6939: $0.7314 / $5.0242 / $0.9382 | 98.6% | 6.9 s | 33.3 min | 0 | 611 |
| B | 1/5 | $1.1105 | $1.1105: $0.0846 / $0.9896 / $0.0363 | 98.3% | 2.5 s | 19.2 min | 0 | 653 |
| Best | 2/5 | $1.9310 | $3.8621: $0.5445 / $2.6244 / $0.6932 | 97.2% | 5.0 s | 20.1 min | 10 | 476 |

Per task (the attempt that counts):

| Task | A reward, cost, calls | B reward, cost, calls | Best reward, cost, calls |
|---|---|---|---|
| nesquena__hermes-webui-330_interface | 0.0, $2.0330, 142 | 0.0, $0.0003, 5 | 0.0, $1.0105, 104 |
| pyinfra-dev__pyinfra-1679_interface | 0.0, $2.4403, 207 | 0.0, $0.1408, 125 | 0.0, $0.6381, 84 |
| copier-org__copier-2646 | 1.0, $0.9088, 87 | 0.0, $0.0956, 88 | 1.0, $1.0271, 118 |
| olofk__fusesoc-776_interface | 1.0, $0.4850, 77 | 1.0, $0.0297, 50 | 1.0, $0.6313, 97 |
| sigma67__ytmusicapi-909_interface | 0.0, $0.8267, 98 | 0.0, $0.8442, 385 | 0.0, $0.5551, 73 |

Where Best did worse than A (computed):

- copier-org__copier-2646: Best cost more than A ($1.0271 vs $0.9088).
- olofk__fusesoc-776_interface: Best cost more than A ($0.6313 vs $0.4850).
- sigma67__ytmusicapi-909_interface: Best took longer than A (20.1 vs 19.4 min).

All attempts (every attempt is kept in runs/; `counts` marks the one in the tables):

| Config | Task | Attempt | Reward | LLM calls | Exception | Infrastructure end | Counts |
|---|---|---|---|---|---|---|---|
| A | nesquena__hermes-webui-330_interface | A-20261211T193934Z | 0.0 | 142 |  |  | yes |
| A | pyinfra-dev__pyinfra-1679_interface | A-20261211T193934Z | 0.0 | 207 | AgentTimeoutError |  | yes |
| A | copier-org__copier-2646 | A-20261211T163943Z | 0.0 | 11 |  | last LLM call failed: exceeded your current quota |  |
| A | copier-org__copier-2646 | A-20261211T174029Z | None | 0 | CancelledError | cancelled by us (harness fix) |  |
| A | copier-org__copier-2646 | A-20261211T193934Z | 1.0 | 87 | AgentTimeoutError |  | yes |
| A | olofk__fusesoc-776_interface | A-20261211T163943Z | None | 3 | CancelledError | cancelled by us (harness fix) |  |
| A | olofk__fusesoc-776_interface | A-20261211T193934Z | 1.0 | 77 |  |  | yes |
| A | sigma67__ytmusicapi-909_interface | A-20261211T193934Z | 0.0 | 98 |  |  | yes |
| B | nesquena__hermes-webui-330_interface | B-20261211T164013Z | 0.0 | 4 |  | last LLM call failed: Connection error |  |
| B | nesquena__hermes-webui-330_interface | B-20261211T193041Z | 0.0 | 5 |  |  | yes |
| B | pyinfra-dev__pyinfra-1679_interface | B-20261211T164013Z | 0.0 | 4 |  | last LLM call failed: Connection error |  |
| B | pyinfra-dev__pyinfra-1679_interface | B-20261211T193041Z | 0.0 | 125 | AgentTimeoutError |  | yes |
| B | copier-org__copier-2646 | B-20261211T164013Z | 0.0 | 76 |  | last LLM call failed: Connection error |  |
| B | copier-org__copier-2646 | B-20261211T173949Z | None | 86 | CancelledError | cancelled by us (harness fix) |  |
| B | copier-org__copier-2646 | B-20261211T193041Z | 0.0 | 88 | AgentTimeoutError |  | yes |
| B | olofk__fusesoc-776_interface | B-20261211T164013Z | 0.0 | 4 |  | last LLM call failed: Connection error |  |
| B | olofk__fusesoc-776_interface | B-20261211T193041Z | None | 16 | VerifierTimeoutError | verifier timed out (3000 s) |  |
| B | olofk__fusesoc-776_interface | B-20261211T211507Z-rerun | 1.0 | 50 |  |  | yes |
| B | sigma67__ytmusicapi-909_interface | B-20261211T164013Z | 0.0 | 4 |  | last LLM call failed: Connection error |  |
| B | sigma67__ytmusicapi-909_interface | B-20261211T193041Z | 0.0 | 385 |  |  | yes |
| Best | nesquena__hermes-webui-330_interface | Best-20261211T195523Z | 0.0 | 104 |  |  | yes |
| Best | pyinfra-dev__pyinfra-1679_interface | Best-20261211T195523Z | 0.0 | 84 |  |  | yes |
| Best | copier-org__copier-2646 | Best-20261211T195523Z | 1.0 | 118 |  |  | yes |
| Best | olofk__fusesoc-776_interface | Best-20261211T195523Z | 1.0 | 97 |  |  | yes |
| Best | sigma67__ytmusicapi-909_interface | Best-20261211T195523Z | 0.0 | 73 |  |  | yes |
<!-- results.py: end generated -->
