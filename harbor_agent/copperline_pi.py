"""Harbor 0.28.0 agents for this repository: Harbor's own Pi agent with two changes.

1. Install (all configurations). Harbor's Pi install fetches nvm from raw.githubusercontent.com and
   git-clones it from github.com in every trial. From this machine GitHub serves at ~0.5-12 KB/s
   (measured 2026-12-11, see runs/observations/), so one install can take longer than the task. The
   install below uploads one tarball instead: node 22.23.5 and Pi 1.8.0, copied out of our pinned
   image localhost/trp2-pi:1.8.0 (scripts/make_pi_bundle.sh). It writes ~/.nvm/nvm.sh as a one-line
   PATH export, because Harbor's run command sources that file. Same Pi, same version, same run
   command for A, B and Best.
2. Plugin (Best only, CopperlinePi). Uploads plugin/, adds `--extension .../copperline-route.ts` to
   Pi's command line, adds the provider keys the router may switch to (read from Harbor's own
   process environment in code: never on a command line or in the job config), and points the
   plugin's records and receipt at Pi's log dir, which Harbor copies back.

Everything else (the run command, token accounting, trajectory) is Harbor's code.

  A / B:  -a harbor_agent.copperline_pi:PinnedPi -m google/gemini-3.8-flash   (or the NIM model)
  Best:   -a harbor_agent.copperline_pi:CopperlinePi -m copperline/auto

With ROUTE=off in Harbor's environment the plugin loads but pins model A (the kill switch).
"""
from __future__ import annotations

import os
import shlex
from pathlib import Path
from typing import Any

from harbor.agents.installed.pi import Pi

REPO = Path(__file__).resolve().parent.parent
PLUGIN_DIR = REPO / "plugin"
REMOTE_PLUGIN_DIR = "/installed-agent/copperline"
REMOTE_PI_DIR = "/installed-agent/pi"
PI_VERSION = "1.8.0"
BUNDLE = Path(os.environ.get("PI_BUNDLE", Path.home() / "trp/pi-bundle/pi-1.8.0-node-22.23.5.tar.gz"))

# Keys the router may need: both pool providers and the classifier's account. Names only; values come
# from os.environ at run time (scripts/run_config.sh exports them from the git-ignored .env).
PACER = Path(__file__).resolve().parent / "pacer" / "request-pacer.ts"
REMOTE_PACER_DIR = "/installed-agent/pacer"
REMOTE_PACER = f"{REMOTE_PACER_DIR}/request-pacer.ts"
ROUTER_KEYS = ("GEMINI_API_KEY", "NVIDIA_API_KEY", "CLOUDFLARE_API_KEY", "CLOUDFLARE_ACCOUNT_ID")
# Non-secret plugin settings passed through when set.
ROUTE_SETTINGS = ("ROUTE", "ROUTE_ENGINE")


class BundledPi(Pi):
    """Harbor's Pi agent, installed from a local bundle of the pinned Pi instead of from GitHub/npm."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        kwargs.setdefault("version", PI_VERSION)
        super().__init__(*args, **kwargs)

    async def install(self, environment) -> None:
        if not BUNDLE.exists():
            raise RuntimeError(f"Pi bundle not found: {BUNDLE} (run scripts/make_pi_bundle.sh)")
        await environment.exec(command=f"mkdir -p {REMOTE_PI_DIR}", user="root")
        await environment.upload_file(BUNDLE, "/installed-agent/pi-bundle.tar.gz")
        await environment.exec(
            command=f"tar -C {REMOTE_PI_DIR} -xzf /installed-agent/pi-bundle.tar.gz && rm /installed-agent/pi-bundle.tar.gz && chmod -R a+rX {REMOTE_PI_DIR}",
            user="root",
        )
        await self.exec_as_agent(
            environment,
            command=(
                'mkdir -p "$HOME/.nvm" && '
                f"printf 'export PATH={REMOTE_PI_DIR}/bin:$PATH\\n' > \"$HOME/.nvm/nvm.sh\" && "
                '. "$HOME/.nvm/nvm.sh" && pi --version'
            ),
        )
        # The free-tier request pacer (harbor_agent/pacer/request-pacer.ts), same in A, B and Best.
        await environment.exec(command=f"mkdir -p {REMOTE_PACER_DIR}", user="root")
        await environment.upload_file(PACER, f"{REMOTE_PACER_DIR}/request-pacer.ts")
        await environment.exec(command=f"chmod -R a+rX {REMOTE_PACER_DIR}", user="root")

    def build_cli_flags(self) -> str:
        flags = super().build_cli_flags()
        return f"{flags} --extension {shlex.quote(REMOTE_PACER)}".strip()


    # Harbor 0.28.0 knows no env var for Pi's `nvidia` provider (observed: "No API key found for
    # nvidia"), and none for our virtual provider. Add the provider's key to Pi's run command here.
    PROVIDER_KEYS = {
        "google": ("GEMINI_API_KEY",),
        "nvidia": ("NVIDIA_API_KEY",),
        "copperline": ROUTER_KEYS,
    }

    def _run_env(self) -> dict[str, str]:
        provider = (self.model_name or "").split("/", 1)[0]
        env = {k: os.environ[k] for k in self.PROVIDER_KEYS.get(provider, ()) if os.environ.get(k)}
        env["PACER_URL"] = os.environ.get("PACER_URL", "http://host.containers.internal:8766")  # scripts/pacer_server.py
        for k in ("PACER_GEMINI_MIN_INTERVAL_MS", "PACER_OPENAI_MIN_INTERVAL_MS"):
            if os.environ.get(k):
                env[k] = os.environ[k]
        env["PI_SUBTASK_EXTENSIONS"] = REMOTE_PACER  # sub-agents share the same pacer
        return env

    async def exec_as_agent(self, environment, command: str, env: dict[str, str] | None = None,
                            cwd: str | None = None, timeout_sec: int | None = None) -> Any:
        if "pi --print" in command:
            env = {**(env or {}), **self._run_env()}
        return await super().exec_as_agent(environment, command, env=env, cwd=cwd, timeout_sec=timeout_sec)


class PinnedPi(BundledPi):
    """Configurations A and B: Pi pinned to one model, no plugin."""

    @staticmethod
    def name() -> str:
        return "pinned-pi"


class CopperlinePi(BundledPi):
    """Configuration Best: Pi with the copperline-route plugin on copperline/auto."""

    @staticmethod
    def name() -> str:
        return "copperline-pi"

    async def configure(self, environment) -> None:
        await super().configure(environment)
        upload = {p for p in ("extension", "src", "policy", "engines", "package.json") if (PLUGIN_DIR / p).exists()}
        await environment.exec(command=f"mkdir -p {REMOTE_PLUGIN_DIR}", user="root")
        for name in sorted(upload):
            src = PLUGIN_DIR / name
            dst = f"{REMOTE_PLUGIN_DIR}/{name}"
            if src.is_dir():
                await environment.upload_dir(src, dst)
            else:
                await environment.upload_file(src, dst)
        if environment.default_user is not None:
            await environment.exec(
                command=f"chown -R {shlex.quote(str(environment.default_user))} {REMOTE_PLUGIN_DIR}",
                user="root",
            )

    def build_cli_flags(self) -> str:
        flags = super().build_cli_flags()
        ext = f"--extension {shlex.quote(REMOTE_PLUGIN_DIR + '/extension/copperline-route.ts')}"
        return f"{flags} {ext}".strip()

    def _run_env(self) -> dict[str, str]:
        env = {**super()._run_env(), **{k: os.environ[k] for k in ROUTE_SETTINGS if os.environ.get(k)}}
        logs = str(self.environment_logs_dir)
        env["ROUTE_RECORDS"] = f"{logs}/route-decisions.jsonl"
        env["ROUTE_RECEIPT"] = f"{logs}/route-receipt.json"
        env["ROUTE_SUBTASK_DIR"] = f"{logs}/subtasks"
        return env
