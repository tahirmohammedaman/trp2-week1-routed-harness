#!/usr/bin/env python3
"""Build the tables in RESULTS.md from committed run files only.

    scripts/results.py [--write]      print, or rewrite the generated block of RESULTS.md

Inputs:  HELDOUT.md (the ids), runs/<A|B|Best>/<id>/<job>/ (collected by scripts/collect.py),
         plugin/policy/route-policy.json (reference prices; each has its source and check date).
Per call: every assistant message in Pi's session files (agent/pi/sessions/*.jsonl), with the
         usage the provider reported; sub-task usage from toolResult messages (Harbor counts it too).

Which attempt counts: the earliest attempt that did not end for an infrastructure reason; if every
attempt did, the last one. An attempt ended for an infrastructure reason when either
  (a) Harbor raised an exception before the agent made any LLM call, or
  (b) the agent's last LLM call failed with a network error (DNS or connection: EAI_AGAIN,
      ENOTFOUND, getaddrinfo, "fetch failed", "Connection error") or with the Gemini free tier's
      quota 429 ("exceeded your current quota"), which Pi 1.8.0 does not retry, or
  (c) the trial was cancelled (Harbor CancelledError): every cancellation in our runs was ours,
      stopping a job to fix the harness (each is listed in KNOWN_GAPS.md), or
  (d) the verifier timed out (Harbor VerifierTimeoutError). Added on 11 Dec, after B's fusesoc
      verifier hung for 3000 s on a patch that passes in 7 s when the verifier is rerun by hand
      (runs/observations/20261211T212500Z-fusesoc-verifier-hang-repro).
These do not depend on the model's or the plugin's choices. The reason is printed for every
attempt, and all attempts stay in runs/.

Figures, per configuration, over the held-out ids:
  passed        tasks with reward 1 out of the held-out total
  cost          reference cost (provider-reported tokens x policy prices), split into uncached
                input (incl. cache writes), cached input and output; total and per passed task
  cache hit     cached input tokens / all input tokens
  latency       median durationMs of successful LLM calls (Pi records it per assistant message)
  wall-clock    median agent execution time per task (Harbor's agent_execution timestamps)
  switches      changes of model between consecutive main-session LLM calls
Actual spend is $0 for every configuration (free tiers).
"""
from __future__ import annotations

import argparse
import json
import re
import statistics
from datetime import datetime
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CONFIGS = ["A", "B", "Best"]
BEGIN = "<!-- results.py: begin generated -->"
END = "<!-- results.py: end generated -->"


def heldout() -> list[str]:
    return re.findall(r"^([A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+)$", (REPO / "HELDOUT.md").read_text(), re.M)


def policy() -> dict:
    return json.loads((REPO / "plugin/policy/route-policy.json").read_text())


def ts(s: str | None) -> datetime | None:
    if not s:
        return None
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def session_messages(attempt: Path) -> list[dict]:
    msgs = []
    for f in sorted((attempt / "agent" / "pi" / "sessions").rglob("*.jsonl")):
        for line in f.read_text().splitlines():
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                continue
            if e.get("type") == "message" and isinstance(e.get("message"), dict):
                msgs.append(e["message"])
    return msgs


def price(models: dict, key: str, u: dict) -> dict:
    p = models.get(key)
    if p is None:
        return {"uncached": 0.0, "cached": 0.0, "output": 0.0, "unpriced": True}
    M = 1_000_000
    return {
        "uncached": (u.get("input", 0) * p["input"] + u.get("cacheWrite", 0) * p["input"] * p["cache_write_multiple"]) / M,
        "cached": u.get("cacheRead", 0) * p["cache_read"] / M,
        "output": u.get("output", 0) * p["output"] / M,
        "unpriced": False,
    }


def analyse(attempt: Path, models: dict) -> dict:
    result = json.loads((attempt / "result.json").read_text())
    msgs = session_messages(attempt)
    calls = [m for m in msgs if m.get("role") == "assistant"]
    reward = ((result.get("verifier_result") or {}).get("rewards") or {}).get("reward")
    cost = {"uncached": 0.0, "cached": 0.0, "output": 0.0}
    tok = {"input": 0, "cacheRead": 0, "cacheWrite": 0, "output": 0}
    lat, unpriced, mix = [], set(), {}
    prev, switches = None, 0
    for m in calls:
        key = f"{m.get('provider')}/{m.get('model')}"
        u = m.get("usage") or {}
        for k in tok:
            tok[k] += u.get(k, 0) or 0
        c = price(models, key, u)
        if c.pop("unpriced"):
            unpriced.add(key)
        for k in cost:
            cost[k] += c[k]
        mix[key] = mix.get(key, 0) + 1
        if m.get("stopReason") not in ("error", "aborted") and m.get("durationMs") is not None:
            lat.append(m["durationMs"])
        if prev is not None and key != prev:
            switches += 1
        prev = key
    # sub-task usage rides on toolResult messages (route_subtask); priced at the sub-task model
    sub_calls = 0
    for m in msgs:
        if m.get("role") == "toolResult" and m.get("usage") and m.get("toolName") == "route_subtask":
            key = (m.get("details") or {}).get("model", "")
            u = m["usage"]
            sub_calls += 1
            for k in tok:
                tok[k] += u.get(k, 0) or 0
            c = price(models, key, u)
            c.pop("unpriced")
            for k in cost:
                cost[k] += c[k]
    ex = result.get("agent_execution") or {}
    t0, t1 = ts(ex.get("started_at")), ts(ex.get("finished_at"))
    exc = result.get("exception_info")
    return {
        "attempt": attempt.name,
        "reward": reward,
        "calls": len(calls),
        "subtasks": sub_calls,
        "tokens": tok,
        "cost": cost,
        "latencies": lat,
        "wall_s": (t1 - t0).total_seconds() if t0 and t1 else None,
        "switches": switches,
        "mix": mix,
        "unpriced": sorted(unpriced),
        "exception": (exc or {}).get("exception_type") if exc else None,
        "infra_crash": infra_reason(exc, calls) is not None,
        "infra_reason": infra_reason(exc, calls),
        "harbor_tokens": {k: (result.get("agent_result") or {}).get(k) for k in ("n_input_tokens", "n_cache_tokens", "n_output_tokens")},
    }


INFRA_ERRORS = re.compile(r"EAI_AGAIN|ENOTFOUND|getaddrinfo|fetch failed|Connection error|exceeded your current quota")


def infra_reason(exc: dict | None, calls: list[dict]) -> str | None:
    if exc and exc.get("exception_type") == "CancelledError":
        return "cancelled by us (harness fix)"
    if exc and exc.get("exception_type") == "VerifierTimeoutError":
        return "verifier timed out (3000 s)"
    if exc and not calls:
        return f"harbor exception before any LLM call ({exc.get('exception_type')})"
    if calls and calls[-1].get("stopReason") == "error":
        m = INFRA_ERRORS.search(str(calls[-1].get("errorMessage") or ""))
        if m:
            return f"last LLM call failed: {m.group(0)}"
    return None


def pick(attempts: list[dict]) -> dict | None:
    for a in attempts:
        if not a["infra_crash"]:
            return a
    return attempts[-1] if attempts else None


def money(x: float) -> str:
    return f"${x:.4f}"


def build() -> str:
    ids = heldout()
    models = policy()["models"]
    rows, per_task, attempts_list = {}, {}, []
    for cfg in CONFIGS:
        chosen = []
        for tid in ids:
            d = REPO / "runs" / cfg / tid
            atts = [analyse(p, models) for p in sorted(d.iterdir())] if d.exists() else []
            for a in atts:
                attempts_list.append((cfg, tid, a))
            c = pick(atts)
            per_task[(cfg, tid)] = c
            if c:
                chosen.append(c)
        passed = sum(1 for c in chosen if c["reward"] == 1)
        cost = {k: sum(c["cost"][k] for c in chosen) for k in ("uncached", "cached", "output")}
        total = sum(cost.values())
        inp = sum(c["tokens"]["input"] + c["tokens"]["cacheRead"] + c["tokens"]["cacheWrite"] for c in chosen)
        cached = sum(c["tokens"]["cacheRead"] for c in chosen)
        lat = [x for c in chosen for x in c["latencies"]]
        walls = [c["wall_s"] for c in chosen if c["wall_s"] is not None]
        rows[cfg] = {
            "ran": len(chosen),
            "passed": passed,
            "cost": cost,
            "total": total,
            "per_pass": total / passed if passed else None,
            "hit": cached / inp if inp else 0.0,
            "lat": statistics.median(lat) if lat else None,
            "wall": statistics.median(walls) if walls else None,
            "switches": sum(c["switches"] for c in chosen),
            "calls": sum(c["calls"] for c in chosen),
        }

    out = []
    out.append(f"Held-out ids: {len(ids)} (HELDOUT.md). Reference prices: plugin/policy/route-policy.json (policy {policy()['policy_version']}). Actual spend: $0 for every configuration (free tiers).\n")
    out.append("| Config | Passed | Cost per passed task: uncached input / cached input / output | Total cost: uncached input / cached input / output | Cache hit rate | Median latency per LLM call | Median wall-clock per task | Switches | LLM calls |")
    out.append("|---|---|---|---|---|---|---|---|---|")
    for cfg in CONFIGS:
        r = rows[cfg]
        if r["per_pass"] is not None:
            n = r["passed"]
            pp = f"{money(r['per_pass'])}: {money(r['cost']['uncached'] / n)} / {money(r['cost']['cached'] / n)} / {money(r['cost']['output'] / n)}"
        else:
            pp = "n/a (0 passed)"
        lat = f"{r['lat'] / 1000:.1f} s" if r["lat"] is not None else "n/a"
        wall = f"{r['wall'] / 60:.1f} min" if r["wall"] is not None else "n/a"
        ran = "" if r["ran"] == len(ids) else f" ({r['ran']} run)"
        out.append(f"| {cfg} | {r['passed']}/{len(ids)}{ran} | {pp} | {money(r['total'])}: {money(r['cost']['uncached'])} / {money(r['cost']['cached'])} / {money(r['cost']['output'])} | {r['hit'] * 100:.1f}% | {lat} | {wall} | {r['switches']} | {r['calls']} |")
    out.append("")
    out.append("Per task (the attempt that counts):\n")
    out.append("| Task | " + " | ".join(f"{c} reward, cost, calls" for c in CONFIGS) + " |")
    out.append("|---|" + "---|" * len(CONFIGS))
    for tid in ids:
        cells = []
        for cfg in CONFIGS:
            c = per_task[(cfg, tid)]
            if not c:
                cells.append("not run")
                continue
            sub = f" (+{c['subtasks']} sub-tasks)" if c["subtasks"] else ""
            cells.append(f"{c['reward']}, {money(sum(c['cost'].values()))}, {c['calls']}{sub}")
        out.append(f"| {tid} | " + " | ".join(cells) + " |")
    out.append("")
    worse = []
    for tid in ids:
        a, b = per_task[("A", tid)], per_task[("Best", tid)]
        if a and b:
            if (b["reward"] or 0) < (a["reward"] or 0):
                worse.append(f"- {tid}: Best failed where A passed.")
            ca, cb = sum(a["cost"].values()), sum(b["cost"].values())
            if cb > ca:
                worse.append(f"- {tid}: Best cost more than A ({money(cb)} vs {money(ca)}).")
            if a["wall_s"] and b["wall_s"] and b["wall_s"] > a["wall_s"]:
                worse.append(f"- {tid}: Best took longer than A ({b['wall_s'] / 60:.1f} vs {a['wall_s'] / 60:.1f} min).")
    out.append("Where Best did worse than A (computed):\n")
    out.extend(worse or ["- nowhere on these runs"])
    out.append("")
    out.append("All attempts (every attempt is kept in runs/; `counts` marks the one in the tables):\n")
    out.append("| Config | Task | Attempt | Reward | LLM calls | Exception | Infrastructure end | Counts |")
    out.append("|---|---|---|---|---|---|---|---|")
    for cfg, tid, a in attempts_list:
        out.append(f"| {cfg} | {tid} | {a['attempt']} | {a['reward']} | {a['calls']} | {a['exception'] or ''} | {a['infra_reason'] or ''} | {'yes' if per_task[(cfg, tid)] is a else ''} |")
    unpriced = sorted({m for _, _, a in attempts_list for m in a["unpriced"]})
    if unpriced:
        out.append(f"\nUnpriced models (cost counted as 0): {', '.join(unpriced)}")
    return "\n".join(out) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    block = build()
    if not a.write:
        print(block)
        return
    path = REPO / "RESULTS.md"
    text = path.read_text() if path.exists() else f"# Results\n\n{BEGIN}\n{END}\n"
    if BEGIN not in text:
        text += f"\n{BEGIN}\n{END}\n"
    head, rest = text.split(BEGIN, 1)
    _, tail = rest.split(END, 1)
    path.write_text(f"{head}{BEGIN}\n{block}{END}{tail}")
    print(f"wrote {path}")
    write_traces()


def write_traces() -> None:
    """traces/<task>.jsonl from the Best attempt that counts (same rule as the tables)."""
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from collect import write_trace
    models = policy()["models"]
    for tid in heldout():
        d = REPO / "runs" / "Best" / tid
        if not d.exists():
            continue
        atts = [(p, analyse(p, models)) for p in sorted(d.iterdir())]
        chosen = pick([a for _, a in atts])
        if not chosen:
            continue
        path = next(p for p, a in atts if a is chosen)
        write_trace(tid, path, json.loads((path / "result.json").read_text()), path.name)
        print(f"traces/{tid}.jsonl <- {path.relative_to(REPO)}")


if __name__ == "__main__":
    main()
