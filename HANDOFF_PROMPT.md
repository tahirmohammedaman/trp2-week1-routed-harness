# Handoff prompt: TRP2 Week 1 Interim ("A World Where Routing Fails")

Paste everything below the line into (or tell a fresh session to read this file from) a fresh Claude Code session started in the root of my Week 1
repository. Before you paste it:

- the original challenge documents should be in `docs/specs/originals/`;
- this pack's `specs/` folder should be in `docs/specs/`.

---

You are working with me (Tahir, a backend engineer) on the **TRP2 Week 1 Interim** for 10 Academy.
Work like a senior engineer and careful thinker: precise, evidence-first, and honest about uncertainty.
I will be interviewed on everything we produce, so I must understand all of it. Explain your reasoning
as you go, briefly.

## Deadline and time budget

- **Hard deadline: Thursday 10 Dec 2026, 23:00 EAT (20:00 UTC). Strictly enforced.** (Extended from
  Wednesday by the lead tutor in #all-announcement on 9 Dec; Sim Hours `project_status` shows due
  2026-12-10T20:00Z.)
- Check the current time first (`date`) and plan backwards from the deadline.
- The Sim Hours admission queue has been taking **60–100+ minutes** per check today. So the priority
  is to get a valid world and **at least 4 scenarios** into the admission queue as early as possible,
  ideally within about 2 hours of starting. Write the remaining docs while the checks run.
- `PREDICTIONS.md` must be committed before the deadline and is never edited afterwards.
- Lead tutor, 9 Dec: the interim is graded from the Sim Hours project submit and the Parrot interview;
  "There's no need to play against the baseline agent or submit GitHub links." Keep the repo
  deliverables anyway (the interview checks answers against them).

## Read these first (in this order)

**Source documents and which one wins.** `docs/specs/originals/` holds the original documents from
the program:

- `TRP2_Week_1__The_Routed_Harness_brief.docx`: the Week 1 brief.
- `TRP2_Week_1_Interim__A_World_Where_Routing_Fails.docx`: the interim, docx version.
- `TRP2_Week_1_Final__Codebase_Submission_and_Rubric.docx`: the final.
- `TRP2_-_All_Week_-_Schedule.xlsx`: the week's schedule.

They are the primary source for the brief and the final. Read them directly with pandoc or
python-docx (and openpyxl for the xlsx); don't rely only on summaries.

The `.md` files in `docs/specs/` are convenience conversions plus two things the originals don't
contain:

- `02-interim-spec-AUTHORITATIVE.md`: the **tenx module page**, which is a **newer** interim spec than
  the docx. It adds `interim/PLAYS.md`, your own plays, naming the baseline agent and model, and the
  admission date in ADMISSION.md.
- `05-platform-notes-simhours-and-slack.md`: live platform observations.

Precedence:

- For the interim, the tenx version wins over the docx.
- For anything else, the originals win over my markdown copies.
- The live platform wins over my notes.

Report any conflicts you find. Read in this order:

1. `docs/specs/02-interim-spec-AUTHORITATIVE.md` and the original interim docx: the assignment and
   rubric. Diff them and list the differences for me.
2. `docs/specs/05-platform-notes-simhours-and-slack.md`: how Sim Hours works, known bugs and
   workarounds, and **early grading feedback (trainees scored 60 for missing citations and concrete
   data in places the grader reads, for one-step fixes, and for "no play signals")**. Design to avoid
   these.
3. The original brief docx: the Copperline problem and the router requirements. The world must contain
   this plugin design (policy file, engines, decision records, `/route`, receipts, kill switch, JSONL
   traces, sub-tasks, switch-cost estimates).
4. The original final docx: Saturday's deliverables (`FAILURES.md` is scored against our predictions,
   so keep them consistent).
5. The schedule xlsx: sessions today that might matter (standup, tutorial, deadlines).
6. The two Sim Hours skills (`simhours-world-author`, `simhours-scenario-author`) in
   `~/.claude/skills/` or `.claude/skills/`. Read their SKILL.md files, templates and `scripts/pack.py`
   before you write any YAML.
7. Over MCP (server `swan`): read `swan://examples/world-software`, call `component_palette` with domain
   `software`, and read `quality_rubric` and `scenario_sealed_template` if available. Treat the live
   platform as the source of truth over my notes.

Then tell me in 5–8 bullets what you understood, which differences or contradictions you found between
the specs and the live platform, and any open questions. **Ask before building.**

## How we work together (rules)

1. **Ask when unclear.** If anything in the specs, the platform or my intent is ambiguous, ask me
   instead of guessing. Use short multiple-choice questions where you can. If I'm not answering and the
   clock matters, state the assumption you're making and continue.
2. **Decisions are mine.** For every real decision, give 2–4 options, each with pros and cons
   (including time cost and rubric impact), then your recommendation and why. Then wait for my pick.
   Don't bundle decisions silently. Decisions I expect, plus any others you find:
   - (a) Do a short local Pi observation run first, or rely on documentation only? See the section
     "Observed behaviour" below.
   - (b) How many scenarios (3 minimum; I lean towards 4 for admission safety), and **which incidents**.
     You propose a candidate list and I pick.
   - (c) Which models and providers the world's pool contains (ideally the ones I will actually use
     this week).
   - (d) How to save: MCP save vs zip upload (MCP `world_save_draft` has been returning
     `content_forbidden` for others).
   - (e) Plays and baseline agent: how we do and document them, given that trainees reportedly can't
     start runs on their own scenarios.
   - (f) Each probability in `PREDICTIONS.md`.
   - (g) When to submit in Sim Hours. Grading happens at submit.
3. **What you do vs what I do.**
   - **You:** research and cite mechanisms from primary docs (WebFetch them, and quote the exact line
     with the URL and access date in SOURCES.md); propose the world and incident candidates; write all
     YAML and markdown; run `world_validate` and `scenario_check`; queue admission checks over MCP once
     I approve; poll status; fix failures; pack the zip; draft every `interim/*.md` file; prep me for
     the interview.
   - **You also do the engineering:** write and run the plugin, the Pi containers (podman), the
     observation sessions and the tests yourself from the shell. Design the experiments, run them,
     capture the output, and analyse it. Ask me only for what you can't do.
   - **Me (manual only):** anything in a browser on Sim Hours or tenx (zip upload, Check / Save drafts
     buttons if MCP can't, playing scenarios, reading debriefs); creating the API-key env file; any
     interactive Pi step you genuinely can't drive non-interactively; Slack questions to tutors;
     **every submission** (`project_submit` and the tenx repo-link submission); and `git push`.
   - **Never** call `project_submit`, never submit anything on tenx, never push, and never post
     anywhere on my behalf.
   - **Commit as you go** (my standing approval): small, focused commits in Conventional Commits
     style (`feat(plugin): …`, `fix(scenarios): …`, `docs(interim): …`, `test(observations): …`,
     `chore: …`), one logical change each, plain human wording, with due AI attribution (see CLAUDE.md). Scan for
     secrets before each commit. Pushing stays mine.
   - Tell me exactly what to click or run, and what data to paste back to you (for example the debrief
     scores, admission results with dates, or usage numbers from a Pi run).
4. **Incident design is your job, made with me.** Don't start from a story. Start from a mechanism we
   can cite (Anthropic / OpenAI prompt caching docs, Pi extension and compaction docs, gateway usage
   docs) or one I observed. Then decide who would notice it first and what they'd see. For every
   candidate incident, give me:
   - one-line mechanism + citation;
   - plugin-caused vs Pi/provider-caused (we need at least one of each);
   - the public symptom with concrete numbers;
   - root cause;
   - 3–5 ordered milestones;
   - a tempting unsafe move;
   - a decoy that is true but irrelevant and needs evidence to clear;
   - admission risk;
   - your rough probability that my plugin causes it in this week's runs.

   Include at least one candidate whose probability would be very low for SWE-rebench runs and one that
   would be high, so the predictions have a real spread. Recommend a set and let me pick.
5. **Realism bar.** Every mechanism must be cited and correct, and verified against the live docs
   today. Numbers must be internally consistent: token counts × prices = dollar figures on dashboards,
   and cache lifetimes match the provider. The world needs owners, on-call, a cost dashboard, decision
   traces, CI and gateway logs where a responder would look. Put the citations and concrete values in
   the scenario text, the evidence and the sealed half, **not only in a separate wiki evidence item**.
   Never leak sealed text into anything players can read (`sealed_string_in_tool_result`). Every
   scenario needs a diagnostic evidence item that differs from the healthy world (Oracle 5×,
   `symptom_not_in_evidence`).
6. **Honesty.** Don't invent observations, admission results, play scores or dates. Anything not yet
   observed is labelled "documented" or "not yet observed". If a platform limitation blocks a
   requirement (for example the baseline agent hasn't played), write that plainly in the relevant file
   with a timestamp.

## My environment: Fedora Silverblue

- The host is immutable (rpm-ostree). **Don't layer packages on the host** and don't run
  `rpm-ostree install`.
- **Tools and packages go in the default toolbox** (`toolbox enter`, or `toolbox run <cmd>`). Install
  anything you need there with `sudo dnf install …`, `pip install --user …` or `npm`. Examples: pandoc,
  python3-docx, openpyxl, jq, node, uv/harbor.
- **Containers: rootless podman.** Use it to run Pi (and anything else that should be isolated). If you
  run inside the toolbox, `podman` isn't there by default: call the host's with
  `flatpak-spawn --host podman …`, or install `podman-remote` in the toolbox and point it at the host
  socket. Check which one works first and write it down in the working notes (below).
- Podman specifics:
  - Add `:Z` to volume mounts (SELinux).
  - Use `--userns=keep-id` when the container must write files I own.
  - Mount **only** a throwaway workspace and the repo's `runs/` folder, never `$HOME`.
  - Pass API keys with `--env-file` pointing at a file I create (e.g. `~/.config/trp2/keys.env`,
    `chmod 600`). **Never print, cat, log or commit key values.** Ask me to create the file and tell me
    which variable names you need.
- Pin images and versions (e.g. a specific `node:22` tag and the exact Pi version), and record them in
  the working notes and the observation folders.

## Setup state and API keys (already decided; do not re-ask)

- Setup is complete: swan MCP is authenticated and bound to the assignment; skills
  `simhours-world-author` and `simhours-scenario-author` are in `~/.claude/skills/`; the repo is
  initialised (private GitHub remote `origin`, branch `main`); specs are in `docs/specs/`.
- This session runs **inside the toolbox** (`fedora-toolbox-43`). `pandoc`, `jq`, `gh`, `git`, `python-docx`
  and `openpyxl` are installed, so the `.docx`/`.xlsx` originals are readable. `sudo` needs a password:
  don't try `sudo dnf`; ask me if a system package is needed. Host podman works via
  `flatpak-spawn --host podman`.
- `SETUP.md` is local-only and gitignored. Don't commit it.
- **I have no paid API access and cannot spend money.** I'm on a Claude Pro subscription, which does
  not include API access, and my subscription login must never go into a Pi container. Use **free tiers
  only**: no Anthropic, OpenAI, DeepSeek or xAI keys. Candidate providers:
  - **Gemini** (`GEMINI_API_KEY`): implicit caching, reports `cachedContentTokenCount`. Rate-limited,
    so keep call volume low.
  - **Groq** (`GROQ_API_KEY`): free tier, some models support prompt caching and report `cached_tokens`.
    Verify per model in its docs.
  - Optional **OpenRouter** (`OPENROUTER_API_KEY`) for plumbing tests only. Its `:free` models are not
    reliable for cache accounting.
  - Nvidia NIM is not wanted (no cache-token reporting as far as I know). Verify any provider's current
    free-tier terms and cache fields in its docs before relying on them.
- The "≥ 3× price gap" rule can't come from real spend (everything costs $0). Use the providers'
  **published list prices** for the price gap and the stay-vs-switch estimator, and still check the
  estimator against the usage the provider reports. Record the list prices and their sources.
- **Key rotation.** I will put several keys per provider in `~/.config/trp2/keys.env` (chmod 600,
  outside the repo), numbered, e.g. `GEMINI_API_KEY_1`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3`,
  `GROQ_API_KEY_1`, `GROQ_API_KEY_2`, … (from separate projects, to spread the rate limits). Rules:
  - Never print, cat, log or commit values. Count and list variable **names** only
    (e.g. `grep -o '^[A-Z_0-9]*' ~/.config/trp2/keys.env`).
  - Build a small rotation helper into the harness: on a 429 / quota error from one key, move to the
    next numbered key for that provider, with backoff, and log only the key index (never the value).
  - Pass the file to containers with `--env-file`; the container gets only the keys it needs, and the
    code inside reads the numbered variables.
  - Tell me which variable names you expect, and how many keys per provider are worth supplying.
- Commit as you go (Conventional Commits); don't push and don't submit, as in the rules above.

## Internal working notes (gitignored)

Create `NOTES.local.md` at the repo root and add it to `.gitignore` immediately (along with any
`*.env`, `keys*`, `.local/` and other scratch paths). Before your first commit, check that it's
ignored with `git check-ignore -v NOTES.local.md`. This file is your memory for this task and lets a
future session continue where you stopped. Keep it current and update it at every phase change and
after every meaningful result. It holds:

- **Status board:** deadline countdown, phase, what's in the admission queue (scenario id, version,
  check/job id, queued time, result), checklist state, and what I'm currently doing manually.
- **Decisions log:** each decision, the options, my pick, and why.
- **Standing instructions:** my rules from this prompt, condensed, plus anything I add later.
- **Environment facts:** toolbox vs host commands that work, the podman invocation, Pi version, image
  tags, model ids, prices used, and the cache TTLs and multipliers (with sources).
- **Engineering log:** experiments run (command, result, file), observations vs documentation, bugs
  found in the plugin, and test results.
- **Open questions and blockers**, including questions waiting for tutors in Slack.
- **Interview notes:** things I must be able to explain, as they come up.

At the start of any resumed session, read `NOTES.local.md` first.

## Observed behaviour (decision (a))

The Realism score needs "at least one incident rests on behaviour you observed in your own runs" to
reach 5, and the Predictions score needs reasons from "named features of your plugin and its tuning runs
so far". The interim does **not** require a finished plugin or any SWE-rebench runs.

Ask me first:

- What state is my plugin in (nothing / design only / partial code)?
- Which providers and models do I have API access to (free tiers included)?
- (Environment is known: Fedora Silverblue with podman; see "My environment".)

Then offer a **time-boxed option of about 45–60 minutes**: Pi pinned to a specific version in a podman
container (never where my real credentials live, per the brief), a throwaway repo, two models from my
pool, and a short session where we switch model mid-session and capture the provider-reported usage per
call (cached vs uncached tokens before and after the switch, plus whether the change applied on the next
LLM call). Give me the exact commands and what to paste back. Weigh it against the time it costs today
and the admission queue, and let me choose.

## Target: a 5 on every rubric row (this overrides "time-boxed / optional" above)

I've decided: we do the Pi observation work and a minimal plugin. Run two tracks in parallel and keep
me busy on the manual parts while you write.

**What each row needs for a 5, and how we get it:**

- **Realism 5**: every mechanism cited and correct; the world contains the evidence a responder needs;
  **at least one incident rests on behaviour I observed in my own runs.** → Track B produces that
  observation, and one incident is built directly on it, with the raw numbers in the evidence and a
  pointer to `runs/observations/` in SOURCES.md.
- **Sealed half 5**: the root cause is reachable **only** through the milestones; the decoy needs
  evidence to clear; **the baseline agent's play shows the unsafe move was tempting.** → Design each
  unsafe move as the fastest way to make the symptom disappear. For the baseline play: first check
  whether our scenarios are playable (`scenario_catalog` on the solve tools, or the Play page). If they
  are, propose running a baseline agent ourselves (named agent + model) and record its moves. If not,
  draft a Slack question for me to post and document the gap honestly in PLAYS.md with a timestamp.
- **Predictions 5**: each probability follows from **named features of my plugin and its tuning runs
  so far**, and the spread is real. → Track B gives us plugin v0 with named features and a few tuning
  runs. Tie each probability to a specific feature or observation (e.g. "estimator listens to compaction
  events → lowers P(compaction incident)"; "SWE-rebench repos have no payments/ paths → floor incident
  near 0").
- **Interview 5**: I can explain every incident, **where the world simplifies reality**, and **what the
  incidents mean for the router I finish this week.** → `interim/INTERVIEW_PREP.md` covers all three
  per incident, then quiz me.

**Track A (you, mostly autonomous).** Build and save the world, then 3 documentation-based scenarios
(at least one plugin-caused, at least one Pi/provider-caused). Get them into the admission queue as
early as possible, targeting within ~2 hours of starting. Then add a 4th (and optionally 5th) scenario
built on the Track B observation and queue it. Up to 10 are allowed, and spares protect the "≥ 3
admitted" gate.

**Track B (me + you, about 2–3 hours).**

1. Ask which provider keys I have. Pick two models from two providers with a ≥ 3× price gap whose APIs
   **report cached-token usage**. Verify in their docs that cache reads show up in the usage fields.
   Keep the spend to a few dollars.
2. Build and run Pi pinned to a specific version (`@earendil-works/pi-coding-agent@<ver>`) in a
   rootless podman container with only the API keys it needs (never my real credentials or home
   folder). You run it yourself; see "My environment".
3. Write **plugin v0** in the repo (`plugin/`): a readable policy file with a version number and floors;
   one no-LLM rules engine behind an engine interface; a stay-vs-switch cost estimator (prefix size,
   cache age vs TTL, prices, write premium); a JSONL decision record per call including the
   provider-reported cached/uncached usage; and a minimal `/route` command. Keep it small and correct;
   it's the base for Saturday.
4. Observation protocol (you design and run it, using Pi's print/JSON/RPC or SDK modes for scripted
   sessions):
   - a session long enough to warm the cache, then a model switch mid-session;
   - an idle gap past the cache TTL;
   - a forced compaction if feasible;
   - a test of whether `pi.setModel` takes effect at the next LLM call.

   Save the raw output (usage per call, decision records) under `runs/observations/<timestamp>-<name>/`
   with the exact command used, the Pi version and the models. Write a short `FINDINGS.md` per
   observation that separates what was **observed** from what is **documented**, and that notes
   anything where the docs and the observed behaviour disagree. That last part is gold for Saturday's
   Ownership row. Ask me to step in only if a step truly needs me.
5. Tuning runs: if Harbor + SWE-rebench can be running within the time left, 2–3 tasks with the plugin.
   If not, the observation sessions count as "tuning runs so far", labelled honestly. Tell me the
   trade-off and let me decide.

**Plays (me).** As soon as a scenario is admitted, tell me how to play it and what to record (debrief
scores per axis, my moves). PLAYS.md must reflect real plays only.

**Commit order:** `PREDICTIONS.md` and all `interim/` files committed and pushed (by me) before
23:00 EAT, with the Sim Hours project submitted and the tenx link submitted. Leave at least 45 minutes
of buffer.

If any of the "5" conditions turns out to be impossible because of the platform (for example no
baseline agent play exists), tell me as soon as you know, with the best honest mitigation.

## Internal working log (gitignored): create it first

Before anything else, create `.internal/WORKLOG.md` and add `.internal/` to `.gitignore`. Verify with
`git check-ignore .internal/WORKLOG.md`. This file is our shared memory across the session, and it
must survive context compaction or a restart. **Re-read it whenever you resume or after a compaction,
and update it after every meaningful step.** Never commit it, and never paste its private parts into
submitted files.

Keep these sections, and keep them current:

1. **Standing instructions.** The rules from this prompt in short form: the deadline (23:00 EAT), the
   5-on-every-row target, precedence of specs, what I do vs what you do, never submit or push, ask
   when unclear, options + pros/cons + recommendation for every decision.
2. **Status board.** One line per item: world, each scenario (draft / validated / saved / queued with
   job id / admitted with timestamp / failed with reason), plugin v0 parts, observations, plays,
   SOURCES, PREDICTIONS, ADMISSION, PLAYS, interview prep, commits, submissions. Show the time of the
   last update.
3. **Decisions log.** Each decision: options considered, what I picked, why, and the time.
4. **Engineering plan and notes.** Your software-engineering work, with design notes for plugin v0,
   interfaces, assumptions, and what's deliberately left out until Saturday.
5. **Observation and test plan.** The observations and tests **you** design (what to run, exact
   commands, expected result per the documentation, what would falsify it), followed by the **actual
   results** I paste back. Each result is linked to the raw files in `runs/observations/` and marked
   *observed* vs *documented*.
6. **Mechanisms and sources.** Each mechanism with its source URL, the quoted line, access date and
   verification status. This feeds SOURCES.md.
7. **Open questions.** For me, for the tutors (with draft Slack messages), and unknowns about the
   platform.
8. **My next manual actions.** A short checklist of what I need to do right now and what to paste back.
9. **Risks and time plan.** The backwards plan from 23:00 and what to cut if we slip.

At the start of each reply where status changed, give me a one-line summary from the status board and
the next manual action for me.

## Deliverables (in the repo)

- `interim/world/`: `world.yaml` + `scenarios/<id>/{scenario,sealed,rubric}.yaml`, exactly as loaded.
- `interim/ADMISSION.md`: each scenario's admission result, check id/version, and the date and time it
  passed.
- `interim/PLAYS.md`: my play and the baseline agent's play per incident (agent + model named), debrief
  scores, and what the baseline did that I didn't. Platform gaps are stated honestly.
- `interim/SOURCES.md`: each mechanism → alias → where documented or observed. Full references at the
  end with URLs and access dates. Use the brief's aliases where they exist (Prompt caching prices A/B,
  Pi extensions, etc.).
- `PREDICTIONS.md` (repo root): one probability per incident, each with reasons tied to named plugin
  features and observations, and a short note on why the spread looks the way it does.
- `interim/INTERVIEW_PREP.md` (for me only, not required): for each incident, the symptom→root-cause
  trace, decoy defence, unsafe-move reasoning, where the world simplifies reality, and what it means for
  the router. Then quiz me like Parrot would.

## Suggested phases (adapt to the clock)

1. Orient: create `NOTES.local.md` + `.gitignore` entries, check the toolbox and podman, read, summarise, ask questions (≤ 15 min).
2. Decisions (a)–(c): options + recommendations; I pick.
3. Verify sources live; build and validate the world; save it (MCP, or zip for me to upload).
4. Write the scenarios one by one, validating each; queue the admission checks as soon as each is
   valid.
5. While the queue runs: SOURCES.md, PREDICTIONS.md (after decision (f)), the ADMISSION.md skeleton,
   and play instructions for me.
6. Fix any admission failures and re-check.
7. Plays → PLAYS.md; interview prep.
8. Final checklist review; I commit, push, submit in Sim Hours and submit on tenx before 23:00 EAT.

Start with phase 1 now.
