#!/usr/bin/env bash
# Serve uv 0.7.13 (the release every SWE-rebench task Dockerfile installs) from this host on :8765.
# The task Dockerfiles take the installer URL as ARG UV_URL; scripts/run_config.sh overrides it with
# a compose overlay pointing here. GitHub release downloads run at ~12 KB/s from this machine
# (measured 2026-12-11), which made every image build time out at 1800 s.
#   One-time setup in ~/trp/uv-mirror: uv-x86_64-unknown-linux-gnu.tar.gz (+ .sha256 from the release),
#   install.sh (checksum-verifying installer), compose-uv-mirror.yaml (the overlay).
set -euo pipefail
dir="${UV_MIRROR_DIR:-$HOME/trp/uv-mirror}"
cd "$dir"
sha256sum -c uv-x86_64-unknown-linux-gnu.tar.gz.sha256
exec python3 -m http.server 8765 --bind 0.0.0.0
