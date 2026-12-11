#!/usr/bin/env bash
# Run one configuration through Harbor 0.28.0 on a list of task ids.
#
#   scripts/run_config.sh <A|B|Best> <ids-file> [extra harbor args...]
#
#   A     Pi 1.8.0 pinned to the strongest pool model (Step 5 preview on NVIDIA NIM), default effort
#   B     Pi 1.8.0 pinned to the cheapest pool model (Nemotron 3.5 Lightning on NVIDIA NIM)
#   Best  Pi 1.8.0 with the copperline-route plugin on copperline/auto (ROUTE_ENGINE, default signals)
#
# ids-file: any file with one SWE-rebench id per line (HELDOUT.md works: lines that are not ids are
# skipped). Tasks run one at a time (-n 1; each task container may use 8 GB).
#
# Keys come from the git-ignored .env at the repo root, renamed to the names Pi expects and exported
# into Harbor's own environment only; they are never put on a command line or in the job config.
# Job dirs go to $HARBOR_JOBS (default ~/trp/harbor-jobs); scripts/collect.py copies them into runs/.
set -euo pipefail
cfg="${1:?config A|B|Best}"; ids_file="${2:?ids file}"; shift 2
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
keys="${TRP2_KEYS_FILE:-$repo/.env}"
jobs="${HARBOR_JOBS:-$HOME/trp/harbor-jobs}"
gem_idx="${GEMINI_KEY_INDEX:-1}"
mkdir -p "$jobs"
# Task images install uv from GitHub releases (~12 KB/s from here); serve the same release locally.
uv_overlay="${UV_MIRROR_DIR:-$HOME/trp/uv-mirror}/compose-uv-mirror.yaml"
curl -fsS -o /dev/null http://127.0.0.1:8765/install.sh || { echo "uv mirror not running: scripts/uv_mirror.sh" >&2; exit 3; }

getkey() { grep -E "^$1=.+" "$keys" | head -n1 | cut -d= -f2-; }
export GEMINI_API_KEY="$(getkey "GEMINI_API_KEY_${gem_idx}")"
export NVIDIA_API_KEY="$(getkey NVIDIA_API_KEY_1)"
cf="$(getkey CLOUDFLARE_API_KEY_1 || true)"; [ -n "$cf" ] && export CLOUDFLARE_API_KEY="$cf"
cfa="$(getkey CLOUDFLARE_ACCOUNT_ID_1 || true)"; [ -n "$cfa" ] && export CLOUDFLARE_ACCOUNT_ID="$cfa"

args=()
while read -r id; do args+=(-i "swe-rebench/$id"); done < <(grep -oE '^[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+$' "$ids_file")
[ "${#args[@]}" -gt 0 ] || { echo "no task ids in $ids_file" >&2; exit 2; }

case "$cfg" in
  A)    agent=(-a harbor_agent.copperline_pi:PinnedPi -m nvidia/stepfun-ai/step-5-preview) ;;
  B)    agent=(-a harbor_agent.copperline_pi:PinnedPi -m nvidia/nvidia/nemotron-3.5-lightning-30b-a3b) ;;
  Best) agent=(-a harbor_agent.copperline_pi:CopperlinePi -m copperline/auto --skip-credential-checks)
        export ROUTE_ENGINE="${ROUTE_ENGINE:-signals}" ;;
  *) echo "config must be A, B or Best" >&2; exit 2 ;;
esac

name="${cfg}-$(date -u +%Y%m%dT%H%M%SZ)${JOB_SUFFIX:+-$JOB_SUFFIX}"
echo "[run_config] config=$cfg tasks=$(( ${#args[@]} / 2 )) job=$name engine=${ROUTE_ENGINE:-n/a} gemini_key=$gem_idx" >&2
cd "$repo"
PYTHONPATH="$repo${PYTHONPATH:+:$PYTHONPATH}" exec harbor run -e podman -d swe-rebench/swe-rebench-leaderboard "${args[@]}" \
  "${agent[@]}" --extra-docker-compose "$uv_overlay" --no-delete -n 1 -o "$jobs" --job-name "$name" -y -q "$@"
