#!/usr/bin/env bash
# Run Pi 1.8.0 in a rootless podman container for one observation.
#
#   run-pi.sh <provider> <key-index> <run-dir> [pi args...]
#
#   provider   groq | gemini | nvidia | jev | tuning, or several joined with + (gemini+nvidia+jev)
#   key-index  1..N, picks <PROVIDER>_API_KEY_<n> from the keys file
#   run-dir    host folder for this run (created); mounted at /run-out
#
# The keys file stays outside the repo. Only the one key the run needs is
# copied, under the name Pi expects, into a chmod-600 temp env file that is
# deleted on exit. Key values are never printed or logged; the log line
# names the provider and the key index only.
set -euo pipefail

KEYS_FILE="${TRP2_KEYS_FILE:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.env}"  # repo-root .env, git-ignored
IMAGE="${TRP2_PI_IMAGE:-localhost/trp2-pi:1.8.0}"

provider="${1:?provider (groq|gemini|nvidia|jev|tuning, joined with +)}"; idx="${2:?key index}"; run_dir="${3:?run dir}"
shift 3

# provider may join several with "+", e.g. gemini+nvidia+jev. gemini/groq use key <idx>;
# nvidia and jev (Cloudflare Workers AI) use key 1, the only one we have.
pairs=()
IFS='+' read -r -a provs <<< "$provider"
for p in "${provs[@]}"; do
  case "$p" in
    groq)   pairs+=("GROQ_API_KEY_${idx}:GROQ_API_KEY") ;;
    gemini) pairs+=("GEMINI_API_KEY_${idx}:GEMINI_API_KEY") ;;
    tuning) pairs+=("GEMINI_API_KEY_${idx}:GEMINI_API_KEY" "GROQ_API_KEY_${idx}:GROQ_API_KEY") ;;
    nvidia) pairs+=("NVIDIA_API_KEY_1:NVIDIA_API_KEY") ;;
    jev)    pairs+=("CLOUDFLARE_API_KEY_1:CLOUDFLARE_API_KEY" "CLOUDFLARE_ACCOUNT_ID_1:CLOUDFLARE_ACCOUNT_ID") ;;
    *) echo "unknown provider: $p" >&2; exit 2 ;;
  esac
done

mkdir -p "$run_dir/workspace" "$run_dir/agent" "$run_dir/home"
tmp_env="$(mktemp "${XDG_RUNTIME_DIR:-/tmp}/pi-env.XXXXXX")"
chmod 600 "$tmp_env"
trap 'rm -f "$tmp_env"' EXIT

# Copy each needed line, renamed. grep output goes straight to the file, never to stdout.
for pair in "${pairs[@]}"; do
  src="${pair%%:*}"; dst="${pair##*:}"
  if ! grep -E "^${src}=.+" "$KEYS_FILE" | head -n1 | sed "s/^${src}=/${dst}=/" >> "$tmp_env"; then
    echo "key ${src} not set in keys file" >&2; exit 3
  fi
done
[ -s "$tmp_env" ] || { echo "no key copied" >&2; exit 3; }
echo "[run-pi] provider=${provider} key_index=${idx} image=${IMAGE}" >&2

podman_cmd=(podman)
if command -v flatpak-spawn >/dev/null 2>&1 && [ -f /run/.containerenv -o -n "${FLATPAK_ID:-}" ]; then
  podman_cmd=(flatpak-spawn --host podman)
fi

# Non-secret settings pass through by name (podman -e NAME reads the value from this environment).
passenv=()
for v in $(compgen -e | grep -E '^(ROUTE|ROUTE_[A-Z_]+|SWITCH_[A-Z_]+)$' || true); do passenv+=(-e "$v"); done

"${podman_cmd[@]}" run --rm -i \
  "${passenv[@]}" \
  --userns=keep-id \
  --env-file "$tmp_env" \
  -e HOME=/run-out/home \
  -v "$(realpath "$run_dir/workspace")":/work:Z \
  -v "$(realpath "$run_dir")":/run-out:Z \
  -w /work \
  "$IMAGE" --agent-dir /run-out/agent "$@"
