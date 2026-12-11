#!/usr/bin/env python3
"""Explain decision records from traces/ in plain words (the Parrot interview draws five).

    scripts/explain.py traces/<task>.jsonl <call_index> [...]   explain these calls
    scripts/explain.py --draw 5 [--seed N]                       draw records at random from traces/

For each record: which model ran, why (the policy rule and the router's steps), what staying on the
previous model (or switching to the other tier) was estimated to cost over the horizon, and what the
provider then reported for the call, priced at the policy's reference prices.
Every number is read from the record; nothing is recomputed.
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def short(m: str | None) -> str:
    return (m or "-").split("/")[-1]


def explain(task: str, r: dict) -> str:
    out = [f"== {task}, call {r.get('call_index')} ({r.get('decision_id')}, policy {r.get('policy_version')}, engine {r.get('engine')})"]
    act = r.get("action")
    if act == "switch":
        out.append(f"Model: {short(r.get('served_model'))}; switched from {short(r.get('from_model'))}.")
    elif act == "first":
        out.append(f"Model: {short(r.get('served_model'))}; first call of the task.")
    else:
        out.append(f"Model: {short(r.get('served_model'))}; stayed.")
    eo = r.get("engine_output") or {}
    ei = r.get("engine_input") or {}
    out.append(f"Engine advice: {eo.get('tier')} at confidence {eo.get('confidence')} ({eo.get('reason')}).")
    out.append(f"Session signals: {', '.join(ei.get('active_signals') or []) or 'none'}; failed commands (last 3) {ei.get('failed_commands_recent')}, "
               f"failing tests {ei.get('failing_tests')}, calls since progress {ei.get('calls_since_progress')}, context {ei.get('context_tokens')} tokens.")
    out.append(f"Rule fired: {r.get('rule_fired')}. Router steps: " + " | ".join(r.get("steps") or []))
    if r.get("floor_id"):
        out.append(f"Floor: {r.get('floor_id')} requires {r.get('floor_tier')}{' (NOT MET)' if r.get('floor_blocked') else ''}.")
    for key, label in (("estimate", "Estimate the router used"), ("estimate_other_tier", "Stay vs other tier")):
        e = r.get(key)
        if e:
            frm = e.get("from") or r.get("from_model")
            to = e.get("to") or r.get("estimate_target")
            out.append(f"{label} over {e.get('horizon')} calls: stay on {short(frm)} ${e.get('stay_usd'):.6f} "
                       f"(cache {'warm' if e.get('stay_warm') else 'cold'}, evidence {e.get('stay_evidence')}, {e.get('since_last_s')} s since last call, TTL {e.get('ttl_s')} s); "
                       f"switch to {short(to)} ${e.get('switch_usd'):.6f} (evidence {e.get('target_evidence')}); cheaper: {e.get('cheaper')}.")
    if r.get("switch_loses"):
        out.append("A switch here loses: " + "; ".join(r["switch_loses"]))
    u = r.get("usage") or {}
    c = r.get("reference_cost_usd") or {}
    if r.get("error"):
        out.append(f"The call failed: {str(r.get('error'))[:200]}")
    else:
        out.append(f"Provider reported: {u.get('input_uncached')} uncached + {u.get('cache_read')} cached input, {u.get('output')} output "
                   f"(field {r.get('provider_cached_field')}); reference cost ${c.get('total', 0):.6f}; {r.get('duration_ms')} ms.")
    out.append(f"Task outcome: reward {r.get('task_reward')}.")
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("trace", nargs="?")
    ap.add_argument("calls", nargs="*", type=int)
    ap.add_argument("--draw", type=int)
    ap.add_argument("--seed", type=int)
    a = ap.parse_args()
    if a.draw:
        pool = []
        for f in sorted((REPO / "traces").glob("*.jsonl")):
            for l in f.read_text().splitlines():
                r = json.loads(l)
                if r.get("kind") == "decision":
                    pool.append((f.stem, r))
        rng = random.Random(a.seed)
        for task, r in rng.sample(pool, min(a.draw, len(pool))):
            print(explain(task, r) + "\n")
        return
    recs = [json.loads(l) for l in Path(a.trace).read_text().splitlines() if l.strip()]
    for r in recs:
        if r.get("kind") == "decision" and (not a.calls or r.get("call_index") in a.calls):
            print(explain(Path(a.trace).stem, r) + "\n")


if __name__ == "__main__":
    main()
