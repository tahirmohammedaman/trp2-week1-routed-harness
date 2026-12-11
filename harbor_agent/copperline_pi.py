"""Harbor 0.28.0 agent: Harbor's own Pi agent, plus the copperline-route plugin.

Harbor's `pi` agent has no pass-through for `--extension`, so this subclass:
  * pins Pi to 1.8.0 (the version every observation in this repo used),
  * uploads plugin/ into the task container (configure),
  * adds `--extension .../copperline-route.ts` to Pi's command line (build_cli_flags),
  * adds to Pi's environment the provider keys the router may switch to, read from Harbor's own
    process environment in code, so they never appear on a command line or in the job config,
  * points the plugin's decision records and receipt at Pi's log dir, which Harbor copies back.

Everything else (install, the run command, token accounting, trajectory) is Harbor's code.

  harbor run -e podman -a harbor_agent.copperline_pi:CopperlinePi -m copperline/auto ...

With ROUTE=off in Harbor's environment the plugin loads but pins model A (the kill switch).
The same class without the plugin is `-a pi --ak version=1.8.0`, used for configs A and B.
"""
from __future__ import annotations

import os
import shlex
from pathlib import Path
from typing import Any

from harbor.agents.installed.pi import Pi

PLUGIN_DIR = Path(__file__).resolve().parent.parent / "plugin"
REMOTE_PLUGIN_DIR = "/installed-agent/copperline"
PI_VERSION = "1.8.0"

# Keys the router may need: both pool providers and Jev's account. Names only; values come from
# os.environ at run time (scripts/run_config.sh exports them from the git-ignored .env).
ROUTER_KEYS = ("GEMINI_API_KEY", "NVIDIA_API_KEY", "CLOUDFLARE_API_KEY", "CLOUDFLARE_ACCOUNT_ID")
# Non-secret plugin settings passed through when set.
ROUTE_SETTINGS = ("ROUTE", "ROUTE_ENGINE", "ROUTE_POLICY_VERSION_EXPECT")


class CopperlinePi(Pi):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        kwargs.setdefault("version", PI_VERSION)
        super().__init__(*args, **kwargs)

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

    def _router_env(self) -> dict[str, str]:
        env = {k: os.environ[k] for k in ROUTER_KEYS + ROUTE_SETTINGS if os.environ.get(k)}
        logs = str(self.environment_logs_dir)
        env["ROUTE_RECORDS"] = f"{logs}/route-decisions.jsonl"
        env["ROUTE_RECEIPT"] = f"{logs}/route-receipt.json"
        env["ROUTE_SUBTASK_DIR"] = f"{logs}/subtasks"
        return env

    async def exec_as_agent(self, environment, command: str, env: dict[str, str] | None = None,
                            cwd: str | None = None, timeout_sec: int | None = None) -> Any:
        # Only the Pi run command carries --extension; install and version checks keep their env.
        if "--extension" in command and REMOTE_PLUGIN_DIR in command:
            env = {**(env or {}), **self._router_env()}
        return await super().exec_as_agent(environment, command, env=env, cwd=cwd, timeout_sec=timeout_sec)
