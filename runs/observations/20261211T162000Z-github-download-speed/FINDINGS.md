# GitHub downloads from this machine are too slow for Harbor's defaults (observed 2026-12-11)

**Label: observed.** These are our measurements on the Fedora Silverblue host running the
Harbor trials, taken 16:05–16:25 UTC with `curl -4` and a 15–40 s cap per URL.

| URL | Speed |
|---|---|
| github.com release asset (uv 0.7.13 tarball, 17.8 MB) | ~12 KB/s (476,637 bytes in 40 s) |
| raw.githubusercontent.com (nvm install.sh) | ~0.45 KB/s |
| nodejs.org (node 22 tarball) | ~1 MB/s |
| registry.npmjs.org (Pi 1.8.0 tarball) | ~1 MB/s |
| IPv6 | no route (`Could not resolve host`) |

Effects on Harbor 0.28.0 runs:
- Every SWE-rebench task Dockerfile installs uv from GitHub (`ARG UV_URL=https://astral.sh/uv/0.7.13/install.sh`).
  The hermes-webui oracle trial failed with `EnvironmentStartTimeoutError` after 1800 s, while the
  build sat in `curl .../uv-x86_64-unknown-linux-gnu.tar.gz`.
- Harbor's Pi install runs the nvm installer from raw.githubusercontent.com in every trial.
- With `--delete` (the default), teardown runs `down --rmi local`, which removes each built image, so
  the slow layer is rebuilt in every trial.

What we changed (scripts/run_config.sh, harbor_agent/copperline_pi.py):
- A compose overlay sets the build arg `UV_URL` to a local installer. It installs the same uv 0.7.13
  tarball, with the checksum verified against GitHub's `.sha256` (`909278eb...2545`). The build now
  takes 2.8 s.
- Pi is installed from one tarball of node 22.23.5 and Pi 1.8.0, copied out of the pinned image.
  This applies to all three configurations.
- `--no-delete` keeps the built images.
