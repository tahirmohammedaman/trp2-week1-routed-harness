# copperline-route: a routed harness for Pi

`copperline-route` is a Pi extension that picks the model for every LLM call of a coding agent. It
chooses between a strong model (Step 5 preview, StepFun) and a cheap one (Nemotron 3.5 Lightning,
NVIDIA), both served by NVIDIA NIM's free tier. The choices follow a versioned policy (`POLICY.md`), and the plugin prices each switch before
it makes it, prompt cache included. It writes a record for every decision and a receipt for every
task, so an engineer can see what it did and turn it off.

Built for TRP2 Week 1 ("The Routed Harness"). The design is in `DESIGN.md` and the results on the
shared held-out tasks are in `RESULTS.md`.

| | Version |
|---|---|
| Pi | **1.8.0** (`@earendil-works/pi-coding-agent@1.8.0`; pinned image `plugin/container/Containerfile`) |
| Harbor | **0.28.0** (`uv tool install harbor==0.28.0`), run with `-e podman` (podman 5.8, podman-compose) |
| Agent adapter | `harbor_agent/copperline_pi.py`: classes `PinnedPi` (configs A and B) and `CopperlinePi` (Best) |
| Policy | `plugin/policy/route-policy.json`, version in its `policy_version` field |

## Install the plugin into Pi 1.8.0 (one command)

```sh
pi install ./plugin
```

Then `pi --provider copperline --model auto` runs Pi with routing on. Check with
`pi --list-models copperline`, which should list `copperline auto`. To try it without installing:
`pi -e plugin/extension/copperline-route.ts --provider copperline --model auto`.

The plugin reads `NVIDIA_API_KEY`, plus `CLOUDFLARE_API_KEY` and `CLOUDFLARE_ACCOUNT_ID` for the
`classifier` engine only (`GEMINI_API_KEY` only for a policy with a Gemini tier).

| Setting | Values |
|---|---|
| `ROUTE` | `off` pins Pi to the policy's `pinned_model_when_off` |
| `ROUTE_ENGINE` | `signals` (default), `rules` or `classifier` |
| `ROUTE_POLICY` | path to the policy file |
| `ROUTE_RECORDS` | path to the decision records file |
| `ROUTE_RECEIPT` | path to the receipt file |

Inside Pi, `/route` explains the last decisions in plain words. `/route off` and `/route on` switch
routing, `/route receipt` shows the receipt so far, and `/route policy` and `/route cache` show the
loaded policy and the cache ledger.

## Run a configuration through Harbor on a list of task ids (one command)

```sh
scripts/run_config.sh <A|B|Best> HELDOUT.md
```

Any file with one SWE-rebench id per line works. Each configuration runs the task ids one at a time;
job directories go to `$HARBOR_JOBS` (default `~/trp/harbor-jobs`).

| Config | Agent | Model |
|---|---|---|
| A | `PinnedPi` | `nvidia/stepfun-ai/step-5-preview`: the strongest pool model, Pi's default effort |
| B | `PinnedPi` | `nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`: the cheapest |
| Best | `CopperlinePi` | `copperline/auto` with the plugin loaded, engine `signals` |

Then:

```sh
scripts/collect.py ~/trp/harbor-jobs/<job>   # copies the trials into runs/<config>/<task>/, scanning for keys
scripts/results.py --write                    # regenerates the table in RESULTS.md from runs/
```

One-time setup on this machine:
- **Keys.** A git-ignored `.env` at the repo root holds `NVIDIA_API_KEY_1`, `CLOUDFLARE_*`, and
  `GEMINI_API_KEY_n` for earlier pools. `run_config.sh` exports only the keys a run needs into Harbor's process
  environment, never onto a command line.
- **Task images.** `scripts/prepull.sh HELDOUT.md` pulls them by their full names, because podman
  refuses short names.
- **Pi bundle.** `scripts/make_pi_bundle.sh` packs node and Pi 1.8.0 from the pinned image. Harbor
  then uploads that bundle into each task container instead of downloading nvm and Pi (see below).
- **uv mirror.** `scripts/uv_mirror.sh` serves uv 0.7.13 locally, checksum-verified against the
  GitHub release; the task images install it while they build.

- **Pacer.** `scripts/pacer_server.py` runs on port 8766 while trials run. Every trial's Pi loads
  `harbor_agent/pacer/request-pacer.ts` (A, B and Best alike), and it keeps the free-tier request
  rates over all concurrent trials: NIM requests at least 1.6 s apart (40 per minute per key),
  Gemini at least 13 s apart.

Why the bundle and the mirror: GitHub downloads run at about 12 KB/s from this machine, and builds timed out at
1800 s (`runs/observations/20261211T162000Z-github-download-speed/`). The bundle and the mirror
install the same Pi and uv versions; only the download source changes.

## Run the tests (no keys needed)

```sh
podman run --rm --userns=keep-id -v "$PWD/plugin":/plugin:Z,ro -w /plugin --entrypoint node \
  localhost/trp2-pi:1.8.0 --test test/core.test.ts test/records.test.ts test/extension.test.ts
```

## Credits: what is forked and what is ours

- **Forked:** `route_subtask` in `plugin/extension/copperline-route.ts` is adapted from Pi 1.8.0's
  `examples/extensions/subagent/index.ts` (MIT, Earendil Works). We kept the way it spawns
  `pi --mode json -p --no-session` and parses its JSON event stream. Ours: the spec builder, the
  model chosen by policy, usage summed and returned on the tool result, and the sub-task records.
- **Subclassed:** `harbor_agent/copperline_pi.py` subclasses Harbor 0.28.0's own `Pi` agent
  (`harbor.agents.installed.pi`), whose run command and token accounting we keep. Ours: the install
  from a local bundle, the plugin upload, `--extension`, and passing keys and `ROUTE_*` settings.
- **Ours:**
  - everything else under `plugin/`: engines, features, policy validation, router, estimator,
    records, receipt and tests;
  - `scripts/`;
  - the observation probes in `plugin/observe/`.

## Repository map

| Path | What |
|---|---|
| `plugin/` | the extension (`extension/`), its logic (`src/`), policy, engine configs and tests |
| `harbor_agent/` | the Harbor agent adapter |
| `scripts/` | run, collect and results scripts; Pi bundle and uv mirror |
| `runs/A`, `runs/B`, `runs/Best` | Harbor output per config and task (result, session logs, reported usage; receipt for Best) |
| `runs/observations/` | our own probes, each with a FINDINGS.md (labelled observed) |
| `traces/` | one JSONL record per Best decision, with the task outcome |
| `POLICY.md`, `DESIGN.md`, `HELDOUT.md` | the policy in plain words, the design, the held-out ids |
| `RESULTS.md`, `FAILURES.md`, `CLAIMS.md`, `KNOWN_GAPS.md`, `MEMO.md` | results and write-up |
| `PREDICTIONS.md` | committed on 10 Dec, before any held-out run; never edited since |
| `interim/` | the interim submission (failure scenarios) |
