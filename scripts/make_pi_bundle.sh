#!/usr/bin/env bash
# Build the Pi install bundle used by harbor_agent/copperline_pi.py: node and Pi 1.8.0 copied out of
# the pinned image localhost/trp2-pi:1.8.0 (plugin/container/Containerfile), as one tarball. Harbor's
# own Pi install downloads nvm from GitHub in every trial, which is too slow from this machine.
set -euo pipefail
out="${1:-$HOME/trp/pi-bundle}"
rm -rf "$out/root"; mkdir -p "$out/root/bin" "$out/root/lib/node_modules/@earendil-works"
cid=$(podman create localhost/trp2-pi:1.8.0)
trap 'podman rm "$cid" >/dev/null' EXIT
podman cp "$cid:/usr/local/bin/node" "$out/root/bin/node"
podman cp "$cid:/usr/local/lib/node_modules/@earendil-works/pi-coding-agent" "$out/root/lib/node_modules/@earendil-works/"
cat > "$out/root/bin/pi" <<'SH'
#!/bin/sh
d="$(cd "$(dirname "$0")" && pwd)"
exec "$d/node" "$d/../lib/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js" "$@"
SH
chmod +x "$out/root/bin/pi"; ln -sf node "$out/root/bin/nodejs"
ver=$("$out/root/bin/node" --version | tr -d v)
tar -C "$out/root" -czf "$out/pi-1.8.0-node-$ver.tar.gz" .
sha256sum "$out/pi-1.8.0-node-$ver.tar.gz"
