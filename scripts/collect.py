#!/usr/bin/env python3
"""Copy one Harbor 0.28.0 job into the repository.

    scripts/collect.py <job-dir> [--config A|B|Best|oracle] [--dry-run]

For each trial in the job:
  runs/<config>/<task-id>/<job-name>/
      result.json            Harbor's trial result (reward, token counts, timings, exception)
      config.json            Harbor's trial config (no env values: keys never go through it)
      verifier/              reward.txt, report.json, test-stdout.txt
      agent/                 pi.txt (Pi's json event stream), pi/sessions/*.jsonl, trajectory.json,
                             and for Best: route-decisions.jsonl, route-receipt.json, subtasks/
      trial.log
  traces/<task-id>.jsonl     Best only: the decision records of the attempt that counts, then one
                             task_outcome record (reward, Harbor token totals, job, attempt).

Every attempt is kept. Which attempt counts is decided by scripts/results.py (rule in RESULTS.md).
Nothing is copied if any file looks like it holds an API key.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
KEY_RE = re.compile(rb"AIza[0-9A-Za-z_-]{20,}|nvapi-[0-9A-Za-z_-]{20,}|sk-or-[0-9A-Za-z_-]{20,}|gsk_[0-9A-Za-z]{20,}|sk-ant-[0-9A-Za-z_-]{20,}")
SKIP_NAMES = {"lock.json"}
MAX_FILE = 40 * 1024 * 1024


def task_id(result: dict) -> str:
    name = result.get("task_name") or result["config"]["task"]["name"]
    return name.split("/", 1)[-1]


def config_of(job: Path, override: str | None) -> str:
    if override:
        return override
    head = job.name.split("-", 1)[0]
    if head in ("A", "B", "Best", "oracle"):
        return head
    sys.exit(f"cannot tell the configuration from job name {job.name}; pass --config")


def scan(paths: list[Path]) -> list[str]:
    bad = []
    for p in paths:
        if p.is_file() and p.stat().st_size <= MAX_FILE and KEY_RE.search(p.read_bytes()):
            bad.append(str(p))
    return bad


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("job", type=Path)
    ap.add_argument("--config")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    job = a.job.resolve()
    cfg = config_of(job, a.config)
    trials = [d for d in sorted(job.iterdir()) if d.is_dir() and (d / "result.json").exists()]
    if not trials:
        sys.exit(f"no finished trials in {job}")

    files = [p for t in trials for p in t.rglob("*") if p.is_file()]
    bad = scan(files)
    if bad:
        sys.exit("refusing to copy: possible API key in\n  " + "\n  ".join(bad))

    for t in trials:
        result = json.loads((t / "result.json").read_text())
        tid = task_id(result)
        dest = REPO / "runs" / cfg / tid / job.name
        reward = ((result.get("verifier_result") or {}).get("rewards") or {}).get("reward")
        print(f"{cfg:6} {tid:42} reward={reward} -> {dest.relative_to(REPO)}")
        if a.dry_run:
            continue
        if dest.exists():
            shutil.rmtree(dest)
        dest.mkdir(parents=True)
        for p in t.rglob("*"):
            if not p.is_file() or p.name in SKIP_NAMES or p.stat().st_size > MAX_FILE:
                continue
            out = dest / p.relative_to(t)
            out.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, out)
        if cfg == "Best":
            write_trace(tid, dest, result, job.name)


def write_trace(tid: str, dest: Path, result: dict, job_name: str) -> None:
    """traces/<task>.jsonl from this attempt. results.py rewrites it if another attempt counts."""
    recs_path = dest / "agent" / "route-decisions.jsonl"
    recs = [json.loads(l) for l in recs_path.read_text().splitlines() if l.strip()] if recs_path.exists() else []
    ar = result.get("agent_result") or {}
    outcome = {
        "kind": "task_outcome",
        "task_id": tid,
        "job": job_name,
        "reward": ((result.get("verifier_result") or {}).get("rewards") or {}).get("reward"),
        "harbor_n_input_tokens": ar.get("n_input_tokens"),
        "harbor_n_cache_tokens": ar.get("n_cache_tokens"),
        "harbor_n_output_tokens": ar.get("n_output_tokens"),
        "exception": (result.get("exception_info") or {}).get("exception_type") if result.get("exception_info") else None,
        "run_dir": str(dest.relative_to(REPO)),
    }
    traces = REPO / "traces"
    traces.mkdir(exist_ok=True)
    with open(traces / f"{tid}.jsonl", "w") as f:
        for r in recs:
            r = {**r, "task_id": tid, "task_reward": outcome["reward"]}
            f.write(json.dumps(r) + "\n")
        f.write(json.dumps(outcome) + "\n")


if __name__ == "__main__":
    main()
