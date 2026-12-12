#!/usr/bin/env python3
"""Compare each switch's estimate with the usage the provider reported.

For every decision record with action "switch" in traces/, print the stay and switch
estimates (USD over the policy's 3-call horizon) next to the reported cost of the 3 calls
that followed, priced with the reference prices in plugin/policy/route-policy.json.
Usage: python3 scripts/switch_check.py [traces_dir]
"""
import glob, json, sys

d = sys.argv[1] if len(sys.argv) > 1 else "traces"
P = json.load(open("plugin/policy/route-policy.json"))["models"]

def cost(m, u):
    p = P[m]
    return (u["input_uncached"] * p["input"] + u["cache_read"] * p["cache_read"] + u["output"] * p["output"]) / 1e6

print("| Task | Call | Rule | Stay estimate | Switch estimate | Reported, next 3 calls | Reported / switch estimate |")
print("|---|---|---|---|---|---|---|")
for f in sorted(glob.glob(f"{d}/*.jsonl")):
    by_call = {}  # a retried call repeats its record; the last one carries the usage
    for r in map(json.loads, open(f)):
        if r.get("kind") == "decision":
            first = by_call.get(r["call_index"])
            if first:  # keep the first record's rule and estimate
                r = {**r, "rule_fired": first["rule_fired"], "estimate": first["estimate"], "action": first["action"]}
            by_call[r["call_index"]] = r
    D = [by_call[k] for k in sorted(by_call)]
    for i, r in enumerate(D):
        if r["action"] != "switch":
            continue
        e = r["estimate"]
        rep = sum(cost(x["model"], x["usage"]) for x in D[i:i + 3])
        task = f.split("/")[-1][:-6]
        print(f"| {task} | {r['call_index']} | {r['rule_fired']} | ${e['stay_usd']:.4f} | ${e['switch_usd']:.4f} | ${rep:.4f} | {rep / e['switch_usd']:.2f} |")
