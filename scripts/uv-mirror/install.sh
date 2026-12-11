#!/bin/sh
# Local stand-in for https://astral.sh/uv/0.7.13/install.sh: installs the same uv 0.7.13 release
# (checksum verified against GitHub's .sha256) from a mirror on the build host, because GitHub
# release downloads run at ~12 KB/s from this machine. Honors UV_INSTALL_DIR like the original.
set -eu
base="${UV_MIRROR:-http://host.containers.internal:8765}"
dir="${UV_INSTALL_DIR:-$HOME/.local/bin}"
tmp="$(mktemp -d)"
if command -v curl >/dev/null 2>&1; then curl -fsSL "$base/uv-x86_64-unknown-linux-gnu.tar.gz" -o "$tmp/uv.tgz"; else wget -qO "$tmp/uv.tgz" "$base/uv-x86_64-unknown-linux-gnu.tar.gz"; fi
echo "909278eb197c5ed0e9b5f16317d1255270d1f9ea4196e7179ce934d48c4c2545  $tmp/uv.tgz" | sha256sum -c - >/dev/null || { echo "uv checksum mismatch" >&2; exit 1; }
tar -xzf "$tmp/uv.tgz" -C "$tmp"
mkdir -p "$dir"
cp "$tmp"/uv-x86_64-unknown-linux-gnu/uv "$tmp"/uv-x86_64-unknown-linux-gnu/uvx "$dir"/
chmod +x "$dir/uv" "$dir/uvx"
rm -rf "$tmp"
echo "uv 0.7.13 installed to $dir (local mirror)"
