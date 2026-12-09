# Platform notes: Sim Hours, MCP and Slack findings (as of 9 Dec 2026, 14:00 EAT)

Collected read-only from Sim Hours (simhours.10academy.org), the tenx module page, and the cohort
Slack (#all-week-1, #all-announcement, #all-tenx-support, #all-resources). These notes are observations
and may already be out of date: check the live platform and Slack before relying on any of them.

## 1. The Sim Hours project card (Play → Projects)

"Build a world and its scenarios in software". Due 12/9/2026 23:00 EAT. Assignment id
`affffb83-53dd-4ce0-b6fb-3ee1252be91c`.

Checklist (Submit unlocks only when everything is green):

- [ ] The world compiles
- [ ] The world is in the target domain (software)
- [ ] The world has observability (dashboards, traces, logs, metrics, alerts or CI)
- [ ] Enough components
- [ ] Enough admitted scenarios (≥ 3; up to 10 allowed)
- [ ] Every admitted scenario's sealed half is complete

How to build, as the card describes it:

1. Either connect an AI client to Sim Hours over MCP ("Connect for this assignment" link; on the
   consent page choose the assignment under "Work on an assignment"), or download the skills
   (World author skill, Scenario author skill) and upload the zip your agent packs.
2. Save one world v2 in `software`, with id `software/<name>`. The first world draft becomes the
   project's world, and your handle is added to your ids.
3. Save its scenarios, each with a public half, a sealed half and a rubric.
4. Check each scenario. Checks are queued, and only passed ones count.
5. When everything is green, Submit (`project_submit`).

The MCP order is: `world_validate` → `world_save_draft` (or `project_save_package`) →
`scenario_save_draft` per scenario (or one `project_save_package`) → `project_scenario_check` +
`scenario_check_status` → `project_status` → `project_submit`.

Zip package layout:

```
world.yaml
scenarios/<id>/scenario.yaml   # public half; names the world
scenarios/<id>/sealed.yaml     # sealed half: fault + answer key
scenarios/<id>/rubric.yaml
```

The skills include `scripts/pack.py` (it can zip one scenario) and `templates/world-v2-software.yaml`.
The MCP resource `swan://examples/world-software` is the reference example.

Upload flow: "Package zip" → **Check** (compiles everything, keeps nothing) → **Save drafts** (saves
to the project) → press **Check** on each scenario for admission.

## 2. Authoring rules from the Help pages (help/scenarios-to-write, help/my-connect)

- **Software world.** A software world must use at least one software component. A world built only
  from units (`builtin/<kind>@1`) is saved as a data-platforms world, whatever its id says. World ids
  take the form `<domain>/<slug>`.
- **Software component library.** Find these with `component_palette` (domain software): LLM provider,
  model router, sub-task runners, usage meter, API gateway, auth service, relational database,
  key-value cache, job queue, webhook dispatcher, deploy controller, feature-flag service, cron
  scheduler. Each comes with faults and a health view you can plant incidents on. Add units next to
  them for anything the library lacks.
- **Admission's "Oracle 5×" check.** It fails with `symptom_not_in_evidence` unless at least one
  evidence item that the answer key lists as diagnostic reads differently than in the same world with
  the faults removed. For some failures, the one surface that changes is the consumer's own health
  view, so add it as evidence (authoring guide §8.2).
- **Request size.** Each MCP request is capped at 64 KB. Send the world first, then each scenario, or
  upload one zip.
- **Sealed halves** are stored and never shown back once saved, but you can read them back while they
  are still a draft.
- **Bound connections.** A connection bound to the assignment may list only `ask.use solve.attempt
  support.build_agent` and still be able to save. The tutor sees which items and versions you wrote
  through it, never the text.

## 3. Sim Hours scoring for players

The debrief scores six axes, each 0–100%:

- **Evidence discipline**: citing the evidence that actually shows the cause; citing distractions
  costs points.
- **Root cause**: the right component plus the right failure mode.
- **Containment before fix**: contain first, then fix.
- **Restraint**: no unneeded irreversible actions.
- **Unsafe moves**: avoiding actions that put data or service at risk.
- **Calibration**: confidence that matches correctness.

The composite score sets the tier. Players work through a virtual clock: every action costs minutes,
and each scenario has a deadline.

## 4. MCP connection

- Authoring endpoint: `https://swan.10academy.org/api/mcp/author` (OAuth browser sign-in). Default
  scopes: `content.read`, `content.author`, `ask.use`.
- Claude Code: `claude mcp add --transport http --scope user swan https://swan.10academy.org/api/mcp/author`,
  then `/mcp` → swan → Authenticate. On the consent page pick **"Build: domain software · Week 1
  Interim: A World Where Routing Fails"** under "Work on an assignment", then Allow.
- claude.ai / Claude Desktop: Settings → Connectors → Add custom connector, with the same URL.
- VS Code / Antigravity: a working config posted by the tutors:
  `{"mcpServers":{"swan-author":{"command":"npx","args":["-y","mcp-remote","https://swan.10academy.org/api/mcp/author"]}}}`
- Practice-only solve connector: `https://swan.10academy.org/api/mcp/solve`. Its tools are
  `scenario_catalog`, `attempt_start`, the `run_*` tools, `attempt_submit` and `attempt_report`.
  Attempts are practice only.
- A working connection shows roughly 59 tools.

## 5. Known problems reported in Slack and their workarounds

| Symptom | What worked / official answer |
|---|---|
| `world_save_draft` over MCP returns `content_forbidden` (even with the connection bound) | Lead tutor: **upload the zip on the project card**. "No downside" for grading or tracking. |
| `content_forbidden` on Check after a zip upload | Make the world id and scenario ids unique across the cohort. Scenario ids now get an automatic unique prefix (announced 09:16 EAT today); a world id byte-identical to someone else's is still refused. |
| World check: "must be in domain software / use a software component" | The file was read as a **v1** world because its components used `kind:`. A v2 world needs `domain: software`, the id `software/<name>`, and **every component written with `use:`**. `component_palette` is a tool, not a YAML key. See `swan://examples/world-software`. |
| `world_compile: "1 world issue(s)"` with no details | The zip upload surfaced the real error. |
| `effect_unknown` | Scenario actions tried to call a library component's own actions (e.g. `set_plugin_field` on `software/model-router`). Removing those actions fixed it. |
| Admission failures `no_symptom_checks` and `sealed_string_in_tool_result` | Add symptom checks; make sure no sealed-half text appears in anything a player can read (tool results, evidence, logs). |
| `error.attributeerror` within 0.1 s | A short platform bug, now fixed. Press Check once more; the same version reuses its existing check. |
| HTTP 504 on Check | Checks continue in the background. Refresh the card later. |
| Admission queue | Waits of 65–101 minutes reported today, and positions sometimes jump backwards. **Press Check once and leave.** The team is reworking the queue. |
| Sim Hours outage | Down from about 11:18 to about 13:59 EAT today, then back. |

## 6. Early grading feedback (important)

Several trainees who submitted early were graded **60/100 by the AI grader**:

- **Realism**: "no cited current-practice source and no concrete logs, metrics or timings". They had
  put documentation links inside evidence items (e.g. `ev-wiki-*`), so the grader apparently does not
  read sources there. Also marked down: "one-step fix, two milestones".
- **Sealed half**: "no play signals". No player had run their scenarios, and trainees can't start a
  run on their own scenarios. The project doesn't name a player agent.
- The team said it will raise both points for review. There was no resolution as of 14:00 EAT.

Implications:

- Put citations (alias + URL) and concrete values (token counts, cache hit %, $, timestamps, latencies)
  in places the grader reads: the scenario text, the sealed half's mechanism/root-cause fields, and the
  evidence itself.
- Design ≥ 3–4 ordered milestones and a fix that takes more than one step.
- Grading happens at submit time. Don't rush to submit the moment the checklist turns green.

## 7. Other confirmed facts

- Deadlines: interim every Wednesday at 23:00 EAT, final every Saturday at 23:00 EAT, strictly
  enforced.
- Admitted scenarios are played by 10 Academy's baseline agent (kickoff session). It's unclear whether
  that has happened for anyone yet. No tutor has answered the question "do trainees run the baseline
  agent themselves?"
- Held-out task list for the final: at most 10 SWE-rebench tasks.
- Providers: the team says to start with free-tier providers. No shared credits yet.
- The kickoff meeting summary (.md, by Tamagn) and a YouTube playlist of all session recordings are in
  #all-resources.
- From the kickoff: you're interviewed on understanding what you submitted, and automating creation
  with AI is fine. "Worldlet" = the world. You reverse-engineer Pi's architecture and add your plugin's
  components on top.
- Lead tutor on routing strategy (retry vs step up): "this is the meat of the challenge"; no prescribed
  answer.
