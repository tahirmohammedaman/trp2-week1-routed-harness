# Project instructions: TRP2 Week 1 (The Routed Harness)

Full brief and history: `HANDOFF_PROMPT.md`. Specs and which one wins: `docs/specs/README.md`.
At the start of every session, read `.internal/WORKLOG.md` (gitignored), then check `date -u`.

## Deadlines
- Interim ("A World Where Routing Fails"): Thu 10 Dec 2026, 20:00 UTC (23:00 EAT). Graded from the
  Sim Hours project submit plus the Parrot interview. `PREDICTIONS.md` is never edited after it is committed.
- Final (codebase and rubric): Sat 12 Dec 2026, 20:00 UTC (23:00 EAT). Spec: `docs/specs/04-final-spec.md`.

## Git
- Commit as you go: small, focused commits, one logical change each.
- Conventional Commits: `type(scope): summary` with types feat, fix, docs, test, build, refactor,
  chore. Scopes used so far: plugin, world, scenarios, interim, observations.
- Plain human wording, with due AI attribution (TRP exception to the global rule, Tahir 10 Dec 2026):
  end each commit with the attribution lines Claude Code provides (the `Claude-Session:` link), or
  `Co-Authored-By: Claude <noreply@anthropic.com>` if none is provided. On 10 Dec all earlier commits
  were rewritten to carry that trailer (dates kept; the old history is on branch `backup/pre-attribution`).
- Before each commit, scan for key patterns (`AIza`, `gsk_`, `sk-`) and confirm that `SETUP.md`,
  `NOTES.local.md`, `.internal/` and `runs/observations/*/agent/auth.json` are still ignored.
- Never push, never call `project_submit`, never submit on tenx, never post on Slack. Tahir does those.

## Secrets and environment
- Keys live in `.env` at the repo root (git-ignored by `.env` and `*.env`, chmod 600; moved there from
  `~/.config/trp2/keys.env` on 11 Dec at Tahir's request). Names are `<PROVIDER>_API_KEY_<n>`, e.g.
  `GEMINI_API_KEY_1..3`, `NVIDIA_API_KEY_1`, `CLOUDFLARE_API_KEY_1`, `CLOUDFLARE_ACCOUNT_ID_1`.
  Never mount `.env` into a container; scripts copy only the keys a run needs. Never print, log or commit values;
  list variable names only.
- Free tiers only (Gemini, Groq, NVIDIA NIM, Cloudflare Workers AI for Jev). No Anthropic, OpenAI, DeepSeek or xAI keys. Never put the Claude
  subscription in a container.
- Fedora Silverblue: run podman with `:Z,ro` mounts and `--userns=keep-id` (plain `podman` when the session
  runs on the host, `flatpak-spawn --host podman` from inside a flatpak/toolbox).
  Mount only the throwaway workspace and `runs/`. Use the pinned image `localhost/trp2-pi:1.8.0`.
- Harbor 0.28.0 (`uv tool install harbor==0.28.0`) drives host podman directly: `harbor run -e podman`, with
  `/usr/bin/podman-compose`. No docker install. Select tasks with `-d swe-rebench/swe-rebench-leaderboard
  -i swe-rebench/<id>` (one `-i` per id). Podman enforces short names, so pre-pull each task image as
  `docker.io/swerebench/sweb.eval.x86_64.<org>_1776_<repo>-<n>[_interface]:latest` before a run.
  Job dirs go to `~/trp/harbor-jobs/` (outside the repo) until collected; scan them for keys first.
- Plugin tests:
  `podman run --rm --userns=keep-id -v "$PWD/plugin":/plugin:Z,ro -w /plugin --entrypoint node localhost/trp2-pi:1.8.0 --test test/core.test.ts test/records.test.ts test/extension.test.ts`

## Honesty
- Label everything observed (our runs, `runs/observations/`), documented (with URL and access date) or fictional.
- Never invent observations, admission results, play scores or dates.
- Never put sealed-half text in anything a player can read.

## Working with Tahir
- For real decisions, give 2–4 options with pros and cons and a recommendation, then wait for the pick.
- Start each reply where status changed with a status line and Tahir's next manual action.
