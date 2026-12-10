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
- Keys live in `~/.config/trp2/keys.env`, outside the repo. Never print, log or commit values;
  list variable names only.
- Free tiers only (Gemini, Groq). No Anthropic, OpenAI, DeepSeek or xAI keys. Never put the Claude
  subscription in a container.
- Fedora Silverblue: run `flatpak-spawn --host podman` with `:Z,ro` mounts and `--userns=keep-id`.
  Mount only the throwaway workspace and `runs/`. Use the pinned image `localhost/trp2-pi:1.8.0`.
- Plugin tests:
  `flatpak-spawn --host podman run --rm --userns=keep-id -v "$PWD/plugin":/plugin:Z,ro -w /plugin --entrypoint node localhost/trp2-pi:1.8.0 --test test/core.test.ts test/records.test.ts test/extension.test.ts`

## Honesty
- Label everything observed (our runs, `runs/observations/`), documented (with URL and access date) or fictional.
- Never invent observations, admission results, play scores or dates.
- Never put sealed-half text in anything a player can read.

## Working with Tahir
- For real decisions, give 2–4 options with pros and cons and a recommendation, then wait for the pick.
- Start each reply where status changed with a status line and Tahir's next manual action.
