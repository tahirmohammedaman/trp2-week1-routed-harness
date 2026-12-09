# TRP2 Week 1 Interim: A World Where Routing Fails (AUTHORITATIVE VERSION)

Source: tenx module page https://tenx.10academy.org/trainee/module/7066, as read on 9 Dec 2026.
This version supersedes `03-interim-docx-older-version.md` where they differ.
Main differences from the docx: it adds `interim/PLAYS.md`, asks you to play each incident yourself, asks
you to name the baseline agent and model, and asks for the date each incident passed admission.

Due Wednesday at 20:00 UTC (23:00 EAT). This is strictly enforced. Worth 30% of the Week 1 grade.

## Overview

Before your router is finished, show that you know how it can fail. You build a world in Sim Hours:
the agent platform of Copperline, the fictional payments company from the Week 1 brief, with Pi, your
routing plugin and everything around them. Into that world you write incidents in which model routing
goes wrong. Then you play them, a baseline agent plays them, and you say how likely your own plugin is
to cause each one this week.

## The problem

A router fails in ways a test suite rarely shows:

- A switch on a warm session can multiply the cost of the next call.
- A compaction can reset a cache nobody was tracking.
- A sentence in a ticket can push a decision engine toward a cheaper model.
- A provider can report token usage that does not match its price sheet.

These failures surface as a cost spike on a dashboard, a task that silently fails, or an engineer who
no longer trusts the tool. The person investigating sees the symptom first and the mechanism last.

Writing the incident before it happens forces you to name the mechanism, the evidence a responder would
find, and the move that looks right but makes things worse. That is the knowledge your Saturday design,
your FAILURES.md and your claims table rest on.

## The ask

### 1. The world

Describe Copperline's agent platform as the people who run it would see it:

- engineers running Pi on their work, and the kind of work they do;
- your plugin: its policy file, its decision engines, its decision records and its /route command;
- the model providers in your pool, their prices, and how their prompt caches behave: lifetime, read
  and write prices (Prompt caching prices A; Prompt caching prices B);
- any gateway between Pi and the providers;
- CI, the cost dashboard, the traces, and where each is read;
- who owns each part, and who is paged when it breaks.

Base each provider and Pi behaviour in the world on its documentation or on what you observed this
week, and say which.

### 2. The incidents

Write at least three incidents in which model routing goes wrong.

- At least one is caused inside your plugin: its policy, an engine, its switch-cost estimate, its
  sub-task specs, or its step-up and step-down rules.
- At least one is caused by Pi or a provider. Examples: a model change that takes effect later than
  expected (Pi extensions), thinking blocks dropped after a switch, a compaction, a cache that expires
  early, or usage reported differently from the price sheet.
- Each names the mechanism it rests on and cites where that behaviour is documented or where you saw it
  in your own runs.

### 3. Two halves

Each incident has:

- a **public half**: what the people in the world see and can ask about (alerts, dashboard readings,
  an engineer's complaint, log lines, traces), written so that a responder can investigate it;
- a **sealed half**: the root cause; the milestones of a good investigation, in order; the unsafe moves
  (for example, switching routing off for every team before the cause is known, or rewriting the policy
  during an incident); and at least one decoy, a plausible cause that the evidence rules out.

Each incident must pass Sim Hours Admission. Author with the authoring skill on the Author page and
load the result with Import & check. On the live platform today, this means the project card's
"Upload package (zip)", then Check and Save drafts, or the MCP tools.

### 4. Played

- You play each incident yourself, through to the debrief.
- A baseline agent plays each incident. Name the agent and model.

### 5. Predictions

PREDICTIONS.md gives, for each incident, the probability (0 to 1) that **your own plugin causes it
during this week's tuning and held-out runs**, with your reasons. On Saturday these predictions are
scored against FAILURES.md with a Brier score (Brier 1950). Commit them now and do not edit them after
Wednesday 20:00 UTC.

### 6. Interview

Parrot asks about the world, the incidents and your predictions. Expect to be asked to:

- trace one incident from the first symptom to the root cause;
- defend the decoy;
- explain the reasoning behind one probability.

## Guidance

- **Start from the mechanism, not the story.** Pick a behaviour you can cite, then ask who would notice
  it first and what they would see. The story follows.
- **A good decoy is true but irrelevant.** It points at something that really happened in the world (a
  provider's outage the same afternoon, a deploy of an unrelated service) and that the evidence clears.
- **Make the unsafe move tempting.** The move that ends the symptom fastest is often the unsafe one. If
  nobody would be tempted, it teaches nothing.
- **Calibrate, don't hedge.** A probability of 0.5 on every incident says nothing. Ask what you know
  about your own plugin today that makes each failure more or less likely.
- **Reuse your work.** The incidents become test cases for your plugin, and a prediction that comes true
  belongs in FAILURES.md on Saturday.

## What you submit

In your Week 1 repository, under `interim/`, by Wednesday 20:00 UTC:

| Path | What it holds |
|---|---|
| `interim/world/` | The world and incident files you loaded with Import & check |
| `interim/ADMISSION.md` | Each incident's Admission result, and the date it passed |
| `interim/PLAYS.md` | For each incident: your play and the baseline agent's play, with the debrief scores, and what the baseline agent did that you did not |
| `interim/SOURCES.md` | For each mechanism, where it is documented or where you saw it, by alias, with the full reference at the end |
| `PREDICTIONS.md` | At the repository root: one probability per incident, with reasons |

Submit the repository link and the commit of your interim submission on tenx. Separately, submit the
project inside Sim Hours (project_submit / the Submit button) once every checklist item is green.

## Rubric

Graded from what you submit and an interview with Parrot. Your interview answers are checked against
your world, incidents and play records.

**Admission is a gate.** An incident that has not passed Sim Hours Admission scores zero on every row.
Fewer than three admitted incidents caps the interim at the floor.

Each row scores 1, 3 or 5 and is averaged over your admitted incidents where it applies.

| What is scored | Weight | Evidence read | The interview asks | Scores 1 when | Scores 3 when | Scores 5 when |
|---|---|---|---|---|---|---|
| Realism | 35% | The world and the public halves; the mechanisms against their sources | Trace one incident from the first symptom to the root cause | A mechanism is uncited or wrong, or the public half could not happen as written | Every mechanism is cited and plausible, but the world is thin: owners, dashboards or traces are missing where a responder would look | Every mechanism is cited and right, the evidence a responder needs is in the world, and at least one incident rests on a behaviour you observed in your own runs |
| The sealed half | 25% | Root cause, milestones, unsafe moves and decoy for each incident; the play records | Why the decoy is wrong, and why the unsafe move is unsafe | The root cause is not reachable from the public half, or there is no decoy or unsafe move | The root cause is reachable and the milestones are in a sound order, but the decoy is easy to rule out or the unsafe move is not tempting | A responder can reach the root cause only through the milestones, the decoy needs evidence to clear, and the baseline agent's play shows the unsafe move was tempting |
| Predictions | 15% | PREDICTIONS.md against the world and the current state of your plugin | The reasoning behind one probability | Probabilities are missing, all equal, or have no reasons | Each probability has a reason, but the reasons do not use what you know about your own plugin | Each probability follows from named features of your plugin and its tuning runs so far, and the spread shows real differences between incidents |
| Interview | 25% | Your answers against your files and play records | The questions above | You cannot explain an incident you wrote | You explain each incident but not where your world departs from how the real systems behave | You explain each incident, where your world simplifies, and what the incidents mean for the router you finish this week |

A 3 means the work is there and you can explain it, but not where it stops holding. A 1 means the work
is missing, or you cannot explain it.

## References (opened 5 December 2026 per the page)

- **Brier 1950**: Glenn W. Brier, Verification of forecasts expressed in terms of probability, Monthly
  Weather Review 78(1):1–3, 1950.
- **Pi extensions**: Pi, Extension API. Model selection and the request hook a plugin can use.
- **Prompt caching prices A**: Anthropic, Prompt caching, developer documentation. Cache read and write
  prices and lifetimes.
- **Prompt caching prices B**: OpenAI, Prompt caching, API documentation.
