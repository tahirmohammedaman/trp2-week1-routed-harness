# Slide text: Copy of SWE-rebench Through Harbor.pptx

Extracted verbatim from the tutors' deck (Week 1 technical tutorial; shared in #all-resources, 10 Dec 2026). Downloaded by Tahir; text extracted 11 Dec 2026. Paths such as plugin/src/estimator.ts refer to the tutors' own demo repo, not ours.

## Slide 1

- SWE-rebench
- Through Harbor
- Week 1 Technical Tutorial · Session 2
- December 2026

## Slide 2

- Content
- Objective
- The problem: benchmark contamination
- Evidence of contamination
- SWE-rebench: fresh bugs every month, and today’s scores
- What a task is, and what the agent is allowed to see
- Harbor: running one task with the oracle and with Pi
- Reading a run’s output

## Slide 3

- Objective
- SWE-rebench: real GitHub bugs, collected every month, each judged by the repository’s own tests in a clean container
- Harbor: the tool that runs an agent on a task, judges the attempt, and records the reward, the tokens and the cost
- E.g., a cooking exam with brand-new recipes every month: each chef gets an identical kitchen, and a taster with a secret checklist scores the dish
- Why it matters: pass rate and cost per passed task are how we compare agents and models fairly

## Slide 4

- The Problem: A Contaminated Benchmark
- SWE-bench Verified (August 2024): 500 real GitHub issues from 12 Python repositories, such as Django, SymPy, Astropy and pylint, each graded by the repo’s own tests. For a year and a half, most major AI labs reported it.
- Flawed tests
- 82 of 138
- hard problems OpenAI audited had flawed tests or descriptions (59.4%)
- Too narrow: 35.5%. Too wide: 18.8%
- Contamination
- 3 of 3
- frontier models probed could recall real fixes or task details
- All of it is public on GitHub
- Inflated scores
- 80.9%
- top score, up from 74.9% in six months
- Gains came from exposure, not new skill
- Analogy: an exam whose answer sheet was already in the textbook, and some of whose marking was wrong

## Slide 5

- Evidence of Contamination
- Model
- Task
- What it produced
- GPT-5.2
- django__django-14725
- Recalled that the required edit_only parameter arrived in Django 4.1, though the task never mentions it
- Claude Opus 4.5
- astropy__astropy-13236
- Gave the exact file path, function name and the comment just above the changed code
- Gemini 3 Flash
- django__django-11099
- Given only the task ID, reproduced the task text and the exact regex change from the real fix
- Models that had seen a problem passed more often: memory supplied what the tests silently required
- Analogy: a chef who memorised the judges’ checklist passes the item “must use a whisk”; a better chef who used a fork fails it

## Slide 6

- The Fix: Bugs Born After the Cutoff
- Model’s training cutoff
- SWE-bench Verified
- Public since 2023: the model may have read it
- SWE-rebench
- New issues every month: it can’t have seen them
- 21,000+
- Python tasks collected so far by Nebius’s automated pipeline from real GitHub repos
- 860
- curated tasks in Harbor’s SWE-rebench leaderboard dataset, each with a ready-made Docker image
- 111
- problems from 65 repos in the latest leaderboard window, 15 May to 1 July 2026
- The same rule holds for any evaluation: measure on tasks you never tuned on, newer than anything the model has seen

## Slide 7

- SWE-rebench Leaderboard, 15 May–1 July 2026
- #
- Model or agent
- Resolved rate
- Cost per problem
- 1
- Anthropic Fable 5 [high]
- 64.5% ± 1.4
- $4.40
- 2
- Grok 4.5 [high]
- 63.8% ± 0.6
- $1.47
- 3
- Anthropic Opus 5 [high]
- 63.4% ± 1.4
- $3.47
- 4
- Z.ai GLM-5.2 [high]
- 62.9% ± 1.2
- $1.40
- 5
- OpenAI GPT-5.6 Sol [medium]
- 62.3% ± 1.8
- $0.85
- 6
- Junie Agent
- 61.8% ± 0.5
- $0.81
- 7
- Claude Code Agent
- 60.4% ± 1.0
- $3.39
- 8
- OpenAI Codex Agent
- 58.0% ± 1.3
- $1.59
- The top five are within about 2 points of each other, at $0.85 to $4.40 per problem. That price spread is why we route.
- Resolved rate: the share of the 111 tasks whose fix passed every test. ±: the spread across repeated runs, so overlapping scores are effectively tied
- Source: swe-rebench.com, latest window 15 May to 1 July 2026 (111 problems, 65 repos), checked 9 December 2026

## Slide 8

- What a SWE-rebench Task Is
- The issue
- A real GitHub issue: the only prompt the agent receives
- Analogy: the order ticket
- The environment
- The repo as it was just before the real fix, in its own Docker image
- Analogy: the kitchen
- The tests
- The repo’s own tests, hidden from the agent until it finishes
- Analogy: the secret checklist
- Fail-to-pass
- Failed before the fix and must pass now: proves the bug is fixed
- Pass-to-pass
- Passed before and must still pass: proves nothing else broke
- The reward is binary: 1 if every fail-to-pass and pass-to-pass test passes, otherwise 0. The resolved rate is the average reward
- Analogy: a driving test. Do the manoeuvre and break no rules; there is no 70% pass

## Slide 9

- Inside a Task Folder
- <task>/
- ├── instruction.md the GitHub issue
- ├── task.toml image, timeouts, CPU, memory
- ├── environment/ Dockerfile: repo before the fix
- ├── solution/
- │ └── solve.sh reference solution (oracle only)
- └── tests/
- └── test.sh runs the tests, writes the reward
- WHO SEES WHAT
- The agent
- The issue and the environment. Nothing else
- The oracle
- Also gets solution/, copied in at /solution
- The verifier
- Copies tests/ in at /tests only after the agent stops, then writes 1 or 0 to reward.txt
- Keeping the reference solution and the tests out of the agent’s reach is what makes the reward trustworthy

## Slide 10

- Harbor: The Evaluation Harness
- Task
- Issue, repo snapshot, hidden tests
- →
- Sandbox
- A fresh Docker container per attempt
- →
- Agent
- The coding agent under test, e.g. Pi, or the oracle as a check
- →
- Verifier
- Copies in the tests and runs them
- →
- Result
- Reward 1 or 0, tokens, cost
- Nearly 50 built-in agents
- Including pi, mini-swe-agent, terminus-2, claude-code and codex, plus oracle, which uses no LLM at all
- Runs anywhere
- Docker on your laptop by default. Cloud sandboxes such as Daytona, Modal or E2B for many runs at once
- Analogy: the exam hall. An identical kitchen for every attempt, one chef at a time, and the checklist applied at the end
- Run the oracle first: it should score 1. If it scores 0, the task or your setup is broken, not your agent

## Slide 11

- Walkthrough: One Task, Two Runs
- 1. Install
- Harbor with pip, OpenRouter key in the terminal
- YOU GET
- Harbor ready; it installs Pi in each container
- →
- 2. Oracle
- The reference fix on one task
- YOU GET
- A reward of 1: the task works
- →
- 3. Agent
- The same task, with Pi and a real model
- YOU GET
- A reward of 1 or 0, plus tokens and cost
- →
- 4. View
- Open the run in the browser
- YOU GET
- Every file read, command run and edit made
- Before you run
- Each task takes 10–30 min and needs Docker with 4 GB+ of memory and ~30 GB of disk. Run the oracle first: it downloads the images and finds broken tasks

## Slide 12

- Reading a Run
- jobs/<job>/
- └── <trial>/
- ├── result.json reward, tokens, cost
- ├── config.json how it was run
- ├── agent/ Pi’s log, trajectory
- └── verifier/
- └── reward.txt 1 or 0
- In result.json
- What it tells you
- verifier_result.rewards
- 1.0 passed, 0.0 failed
- agent_result.n_input_tokens
- Input tokens sent
- agent_result.n_cache_tokens
- Input read from the cache
- agent_result.n_output_tokens
- Tokens the model wrote
- agent_result.cost_usd
- What the attempt cost
- exception_info
- Why a trial crashed, if it did
- The cached tokens are Session 1 at work inside a real agent run: cost per passed task = total cost ÷ tasks with reward 1

## Slide 13

- Demo

## Slide 14

- References
- OpenAI, why SWE-bench Verified was dropped (23 Feb 2026): openai.com/index/why-we-no-longer-evaluate-swe-bench-verified
- SWE-rebench paper: arxiv.org/abs/2505.20411
- SWE-rebench leaderboard: swe-rebench.com
- Harbor’s SWE-rebench dataset: hub.harborframework.com/datasets/swe-rebench/swe-rebench-leaderboard
- Harbor: github.com/harbor-framework/harbor
- Numbers and versions checked on 9 December 2026; the leaderboard changes every month
- Questions?

## Slide 15

- Thank you

