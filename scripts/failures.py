#!/usr/bin/env python3
"""Check the Best decision records for each failure predicted in PREDICTIONS.md, and score the
predictions (Brier 1950: mean of (p - o)^2, o = 1 if it happened, else 0).

    scripts/failures.py [traces-dir ...]      default: traces/ (the held-out Best runs)

What counts as "it happened" (PREDICTIONS.md: same mechanism, same kind of harm):
  C1 payments-review-off-floor  a call served below a floor that applied to it (floor_blocked, or the
                                 served tier ranks under floor_tier)
  C2 budget-alarm-cache-blind   the provider's cached-token field changes name for one model within a
                                 task, or disappears after it was reported, while Pi still reports usage
  C3 tuning-cache-looks-dead    an estimate priced a model as never caching ("never" evidence) although
                                 that model reported cached tokens in the same task
  C4 prefix-banner-cache-miss   the system prompt digest (payload.system_sha) changes between calls to the
                                 same model within a task, with no compaction in between
Prints the evidence (task, call index) for each, then the Brier score. The PREDICTIONS.md probabilities
are read from its table.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
RANK = {"cheap": 0, "strong": 1}


def predictions() -> dict[str, float]:
    out = {}
    for line in (REPO / "PREDICTIONS.md").read_text().splitlines():
        m = re.match(r"\|\s*(C\d)\s*\|.*\|\s*\*\*([0-9.]+)\*\*\s*\|\s*$", line)
        if m:
            out[m.group(1)] = float(m.group(2))
    return out


def load(dirs: list[Path]) -> dict[str, list[dict]]:
    tasks = {}
    for d in dirs:
        for f in sorted(d.glob("*.jsonl")):
            tasks[f"{d.name}/{f.stem}"] = [json.loads(l) for l in f.read_text().splitlines() if l.strip()]
    return tasks


def check(tasks: dict[str, list[dict]]) -> dict[str, list[str]]:
    ev = {"C1": [], "C2": [], "C3": [], "C4": []}
    for task, recs in tasks.items():
        decisions = [r for r in recs if r.get("kind") == "decision"]
        # C1
        for r in decisions:
            ft, tier = r.get("floor_tier"), r.get("tier")
            if r.get("floor_blocked") or (ft and tier and RANK.get(tier, 0) < RANK.get(ft, 0)):
                ev["C1"].append(f"{task} call {r.get('call_index')}: served {r.get('served_model')} ({tier}) under floor {r.get('floor_id')} ({ft})")
        # C2
        fields: dict[str, set] = {}
        seen_field: dict[str, bool] = {}
        for r in decisions:
            if r.get("error") or not r.get("usage"):
                continue
            m, fld = r.get("served_model"), r.get("provider_cached_field")
            if fld:
                fields.setdefault(m, set()).add(fld)
                seen_field[m] = True
            elif seen_field.get(m):
                ev["C2"].append(f"{task} call {r.get('call_index')}: {m} sent no cached-token field after reporting one earlier")
        for m, fs in fields.items():
            if len(fs) > 1:
                ev["C2"].append(f"{task}: {m} reported cached tokens under {sorted(fs)}")
        # C3
        reported = {r.get("served_model") for r in decisions if (r.get("usage") or {}).get("cache_read", 0) > 0}
        for r in decisions:
            for key in ("estimate", "estimate_other_tier"):
                e = r.get(key)
                if not e:
                    continue
                frm = e.get("from") or r.get("from_model")
                to = e.get("to") or r.get("estimate_target")
                for model, evid in ((frm, e.get("stay_evidence")), (to, e.get("target_evidence"))):
                    if evid == "never" and model in reported:
                        ev["C3"].append(f"{task} call {r.get('call_index')} ({key}): {model} priced as never caching, but it reported cached tokens in this task")
        # C4
        last_sha: dict[str, str] = {}
        for r in recs:
            if r.get("kind") == "compact":
                last_sha.clear()
                continue
            if r.get("kind") != "decision" or r.get("error"):
                continue
            m, sha = r.get("served_model"), (r.get("payload") or {}).get("system_sha")
            if not sha:
                continue
            if m in last_sha and last_sha[m] != sha:
                ev["C4"].append(f"{task} call {r.get('call_index')}: system prompt digest on {m} changed {last_sha[m]} -> {sha}")
            last_sha[m] = sha
    return ev


def main() -> None:
    dirs = [Path(a) for a in sys.argv[1:]] or [REPO / "traces"]
    tasks = load(dirs)
    preds = predictions()
    ev = check(tasks)
    print(f"Traces checked: {len(tasks)} task(s), {sum(1 for rs in tasks.values() for r in rs if r.get('kind') == 'decision')} decision record(s)\n")
    total = 0.0
    print("| Incident | P (PREDICTIONS.md) | Happened | (p - o)^2 | Evidence |")
    print("|---|---|---|---|---|")
    for c in sorted(preds):
        o = 1 if ev.get(c) else 0
        sq = (preds[c] - o) ** 2
        total += sq
        first = ev[c][0] if ev.get(c) else "none found"
        more = f" (+{len(ev[c]) - 1} more)" if len(ev.get(c, [])) > 1 else ""
        print(f"| {c} | {preds[c]:.2f} | {'yes' if o else 'no'} | {sq:.4f} | {first}{more} |")
    print(f"\nBrier score: {total / len(preds):.4f} over {len(preds)} predictions (0 is perfect; always saying 0.5 scores 0.25)")
    for c in sorted(ev):
        if len(ev[c]) > 1:
            print(f"\n{c} evidence:")
            for line in ev[c]:
                print(f"- {line}")


if __name__ == "__main__":
    main()
