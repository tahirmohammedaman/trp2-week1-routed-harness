#!/usr/bin/env python3
"""Cache probe: drive one Pi 1.8.0 RPC session through a fixed step list and
record what the provider reports for every call.

    cache_probe.py --provider groq --key 1 --model openai/gpt-oss-20b \
        --alt-model openai/gpt-oss-120b --prefix-tokens 2500 \
        --steps p,p,switch:alt,p,switch:main,p,idle:120,p  --name groq-switch

Steps
  p            send one short prompt and wait for agent_settled
  switch:alt   RPC set_model to --alt-model (switch:main goes back)
  idle:N       sleep N seconds with the session open
  compact      RPC compact

With --extension the routing plugin (plugin/extension/copperline-route.ts, its src/ and
policy/) is copied into the workspace and loaded with `-e`; it writes its decision records
to workspace/route-decisions.jsonl. With --provider tuning both tuning keys are passed and
--model / --alt-model are given as provider/id. --prompts replaces the built-in questions
("|"-separated).

Output goes to runs/observations/<UTC-timestamp>-<name>/:
  events.jsonl   every stdout record from Pi, each wrapped with a host timestamp
  calls.jsonl    one line per assistant message_end: step, model, usage, wall time
  run.json       the exact command, versions, parameters and step list
  stderr.log     Pi's stderr (the launcher logs provider + key index only)

Usage numbers are what Pi reports in message.usage after it maps the
provider's response. Pi's `cost` is computed from Pi's own model catalog
(`totalFromProvider: false` in the smoke run), so cost here is Pi's estimate,
not the provider's bill.
"""
import argparse
import datetime as dt
import json
import os
import pathlib
import subprocess
import sys
import threading
import time

REPO = pathlib.Path(__file__).resolve().parents[2]
LAUNCHER = REPO / "plugin" / "container" / "run-pi.sh"

# Deterministic filler for the stable prefix: a made-up house style guide.
# ~4 characters per token is the working estimate; the provider's own count
# is what we record.
_RULES = [
    "Every public function has a docstring that states inputs, outputs and failure modes.",
    "Money is stored as integer minor units; never use floating point for amounts.",
    "Retries use capped exponential backoff with jitter and a retry budget per caller.",
    "A migration ships in two releases: additive change first, removal after one week.",
    "Feature flags carry an owner and an expiry date in the flag description.",
    "Logs never include secrets, tokens, card numbers or full email addresses.",
    "Each service exposes /healthz for liveness and /readyz for readiness, separately.",
    "Timeouts are set on every outbound call and are shorter than the caller's timeout.",
    "Idempotency keys are required on every write endpoint that a client may retry.",
    "Review checklists for payments/ and auth/ require a second reviewer from the owning team.",
]


def build_prefix(target_tokens: int) -> str:
    lines = ["# Copperline engineering handbook (test fixture, stable prefix)", ""]
    i = 0
    while sum(len(l) for l in lines) < target_tokens * 4:
        r = _RULES[i % len(_RULES)]
        lines.append(f"Rule {i + 1:04d}. {r} (section {i // len(_RULES) + 1}, item {i % len(_RULES) + 1})")
        i += 1
    lines.append("")
    lines.append("When asked a question, answer in at most five words.")
    return "\n".join(lines)


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds")


class Probe:
    def __init__(self, args, run_dir: pathlib.Path):
        self.args = args
        self.run_dir = run_dir
        self.events = open(run_dir / "events.jsonl", "w")
        self.calls = open(run_dir / "calls.jsonl", "w")
        self.stderr = open(run_dir / "stderr.log", "w")
        self.lock = threading.Condition()
        self.settled = 0
        self.responses = {}
        self.step_label = "start"
        self.step_started = time.monotonic()
        if args.provider == "tuning":
            self.pi_provider, model_id = args.model.split("/", 1)
        else:
            self.pi_provider, model_id = {"groq": "groq", "gemini": "google"}[args.provider], args.model
        cmd = [str(LAUNCHER), args.provider, str(args.key), str(run_dir),
               "--provider", self.pi_provider, "--model", model_id,
               "--no-session", "-ne", "-nc", "-nt", "--offline",
               "--append-system-prompt", "/work/prefix.md",
               "--mode", "rpc"]
        if args.extension:
            cmd += ["-e", "/work/plugin/extension/copperline-route.ts"]
        if args.thinking:
            cmd += ["--thinking", args.thinking]
        self.cmd = cmd
        self.proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     stderr=self.stderr)
        self.reader = threading.Thread(target=self._read, daemon=True)
        self.reader.start()

    def _read(self):
        for raw in self.proc.stdout:
            line = raw.rstrip(b"\r\n")
            if not line:
                continue
            try:
                rec = json.loads(line)
            except json.JSONDecodeError:
                continue
            t = now_iso()
            # message_update deltas are bulky and not needed for usage analysis
            if rec.get("type") != "message_update":
                self.events.write(json.dumps({"t": t, "step": self.step_label, "rec": rec}) + "\n")
                self.events.flush()
            typ = rec.get("type")
            if typ == "response":
                with self.lock:
                    self.responses[rec.get("id")] = rec
                    self.lock.notify_all()
            elif typ == "message_end" and (rec.get("message") or {}).get("role") == "assistant":
                m = rec["message"]
                self.calls.write(json.dumps({
                    "t": t,
                    "step": self.step_label,
                    "elapsed_s": round(time.monotonic() - self.step_started, 3),
                    "provider": m.get("provider"),
                    "model": m.get("model"),
                    "api": m.get("api"),
                    "usage": m.get("usage"),
                    "stopReason": m.get("stopReason"),
                    "errorMessage": m.get("errorMessage"),
                }) + "\n")
                self.calls.flush()
            elif typ == "agent_settled":
                with self.lock:
                    self.settled += 1
                    self.lock.notify_all()

    def send(self, obj):
        self.proc.stdin.write((json.dumps(obj) + "\n").encode())
        self.proc.stdin.flush()

    def wait_response(self, rid, timeout=60):
        end = time.monotonic() + timeout
        with self.lock:
            while rid not in self.responses:
                left = end - time.monotonic()
                if left <= 0:
                    raise TimeoutError(rid)
                self.lock.wait(left)
            return self.responses[rid]

    def prompt(self, n, text, timeout=240):
        with self.lock:
            before = self.settled
        rid = f"p{n}"
        self.send({"id": rid, "type": "prompt", "message": text})
        resp = self.wait_response(rid)
        if not resp.get("success") or (resp.get("data") or {}).get("disposition") == "handled":
            return resp
        end = time.monotonic() + timeout
        with self.lock:
            while self.settled == before:
                left = end - time.monotonic()
                if left <= 0:
                    raise TimeoutError(rid + " settle")
                self.lock.wait(left)
        return resp

    def close(self):
        try:
            self.proc.stdin.close()
        except Exception:
            pass
        try:
            self.proc.wait(timeout=30)
        except subprocess.TimeoutExpired:
            self.proc.terminate()
        self.reader.join(timeout=5)
        for f in (self.events, self.calls, self.stderr):
            f.close()


QUESTIONS = [
    "Which unit is money stored in?",
    "What do feature flags carry?",
    "How many releases does a migration take?",
    "What must logs never include?",
    "Which endpoints need idempotency keys?",
    "Who reviews payments changes?",
    "What is /readyz for?",
    "How are retries spaced?",
    "What goes in a docstring?",
    "Which timeout is shorter?",
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--provider", required=True, choices=["groq", "gemini", "tuning"])
    ap.add_argument("--extension", action="store_true", help="load the copperline-route plugin")
    ap.add_argument("--prompts", help="'|'-separated prompts used instead of the built-in questions")
    ap.add_argument("--key", type=int, default=1)
    ap.add_argument("--model", required=True)
    ap.add_argument("--alt-model")
    ap.add_argument("--prefix-tokens", type=int, default=2500)
    ap.add_argument("--steps", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--thinking", default="off")
    ap.add_argument("--min-gap", type=float, default=0.0,
                    help="minimum seconds between prompts (free-tier TPM pacing)")
    args = ap.parse_args()

    ts = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    run_dir = REPO / "runs" / "observations" / f"{ts}-{args.name}"
    (run_dir / "workspace").mkdir(parents=True, exist_ok=True)
    (run_dir / "workspace" / "prefix.md").write_text(build_prefix(args.prefix_tokens))
    if args.extension:
        import shutil
        for sub in ("extension", "src", "policy"):
            shutil.copytree(REPO / "plugin" / sub, run_dir / "workspace" / "plugin" / sub)
    questions = args.prompts.split("|") if args.prompts else QUESTIONS

    steps = [s.strip() for s in args.steps.split(",") if s.strip()]
    probe = Probe(args, run_dir)
    meta = {
        "started": now_iso(),
        "pi_version": "1.8.0",
        "image": os.environ.get("TRP2_PI_IMAGE", "localhost/trp2-pi:1.8.0"),
        "command": probe.cmd,
        "args": {k: v for k, v in vars(args).items()},
        "steps": steps,
        "step_log": [],
    }
    n = 0
    last_prompt = 0.0
    try:
        for i, step in enumerate(steps):
            probe.step_label = f"{i:02d}:{step}"
            probe.step_started = time.monotonic()
            entry = {"i": i, "step": step, "t_start": now_iso()}
            if step == "p":
                gap = args.min_gap - (time.monotonic() - last_prompt)
                if last_prompt and gap > 0:
                    time.sleep(gap)
                    probe.step_started = time.monotonic()
                    entry["t_start"] = now_iso()
                q = questions[n % len(questions)]
                resp = probe.prompt(n, q)
                entry["response"] = {"success": resp.get("success"), "data": resp.get("data"),
                                     "error": resp.get("error")}
                n += 1
                last_prompt = time.monotonic()
            elif step.startswith("switch:"):
                which = step.split(":", 1)[1]
                model = args.alt_model if which == "alt" else args.model
                rid = f"s{i}"
                prov, mid = (model.split("/", 1) if args.provider == "tuning" else (probe.pi_provider, model))
                probe.send({"id": rid, "type": "set_model", "provider": prov, "modelId": mid})
                resp = probe.wait_response(rid)
                entry["model"] = model
                entry["response"] = {"success": resp.get("success"), "error": resp.get("error")}
            elif step.startswith("idle:"):
                secs = float(step.split(":", 1)[1])
                time.sleep(secs)
                entry["slept_s"] = secs
            elif step == "compact":
                rid = f"c{i}"
                probe.send({"id": rid, "type": "compact"})
                resp = probe.wait_response(rid, timeout=240)
                entry["response"] = {"success": resp.get("success"), "error": resp.get("error")}
            else:
                raise SystemExit(f"unknown step {step}")
            entry["t_end"] = now_iso()
            meta["step_log"].append(entry)
            print(json.dumps(entry), file=sys.stderr, flush=True)
    finally:
        probe.close()
        meta["finished"] = now_iso()
        (run_dir / "run.json").write_text(json.dumps(meta, indent=2))
        print(str(run_dir))


if __name__ == "__main__":
    main()
