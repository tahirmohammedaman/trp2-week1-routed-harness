#!/usr/bin/env bash
# Pull the SWE-rebench task images for a list of ids by their fully qualified names. Podman enforces
# short-name resolution and cannot prompt without a TTY, so Harbor's `FROM swerebench/...` build fails
# unless the image is already local.   scripts/prepull.sh <ids-file | id...>
set -euo pipefail
ids=()
for a in "$@"; do
  if [ -f "$a" ]; then while read -r id; do ids+=("$id"); done < <(grep -oE '^[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+$' "$a"); else ids+=("$a"); fi
done
for id in "${ids[@]}"; do
  img="docker.io/swerebench/sweb.eval.x86_64.$(echo "${id/__/_1776_}" | tr 'A-Z' 'a-z'):latest"
  if podman image exists "$img"; then echo "have $img"; else echo "pull $img"; podman pull -q "$img" >/dev/null; fi
done
