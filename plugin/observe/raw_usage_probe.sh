#!/usr/bin/env bash
# Raw provider usage, bypassing Pi: send the same long prefix N times and keep
# each response's usage block, to tell "the provider did not cache" apart from
# "Pi did not map the provider's cached-token field".
#
#   raw_usage_probe.sh <groq|gemini> <key-index> <model> <prefix-file> <out-dir> [n=3] [gap_s=20]
#
# The key is written into a chmod-600 curl header file under $XDG_RUNTIME_DIR
# (deleted on exit), so it never appears in argv, stdout or the saved files.
set -euo pipefail
provider="$1"; idx="$2"; model="$3"; prefix_file="$4"; out="$5"; n="${6:-3}"; gap="${7:-20}"
KEYS_FILE="${TRP2_KEYS_FILE:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.env}"  # repo-root .env, git-ignored
mkdir -p "$out"
hdr="$(mktemp "${XDG_RUNTIME_DIR:-/tmp}/hdr.XXXXXX")"; chmod 600 "$hdr"
trap 'rm -f "$hdr"' EXIT

case "$provider" in
  groq)
    var="GROQ_API_KEY_${idx}"
    grep -E "^${var}=.+" "$KEYS_FILE" | head -n1 | sed "s/^${var}=/Authorization: Bearer /" > "$hdr"
    url="https://api.groq.com/openai/v1/chat/completions" ;;
  gemini)
    var="GEMINI_API_KEY_${idx}"
    grep -E "^${var}=.+" "$KEYS_FILE" | head -n1 | sed "s/^${var}=/x-goog-api-key: /" > "$hdr"
    url="https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent" ;;
  *) echo "provider?" >&2; exit 2 ;;
esac
[ -s "$hdr" ] || { echo "key ${var} not set" >&2; exit 3; }
echo "[raw] provider=${provider} key_index=${idx} model=${model} n=${n} gap=${gap}s" >&2

for i in $(seq 1 "$n"); do
  if [ "$provider" = groq ]; then
    body=$(jq -n --rawfile p "$prefix_file" --arg m "$model" \
      '{model:$m, messages:[{role:"system",content:$p},{role:"user",content:"Which unit is money stored in? Five words max."}], max_tokens:64}')
  else
    body=$(jq -n --rawfile p "$prefix_file" \
      '{systemInstruction:{parts:[{text:$p}]}, contents:[{role:"user",parts:[{text:"Which unit is money stored in? Five words max."}]}], generationConfig:{maxOutputTokens:64}}')
  fi
  t=$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)
  resp=$(curl -sS -H @"$hdr" -H 'Content-Type: application/json' -d "$body" "$url" -w '\n%{http_code}')
  code=$(tail -n1 <<<"$resp"); json=$(sed '$d' <<<"$resp")
  if [ "$provider" = groq ]; then
    usage=$(jq -c '.usage // .error' <<<"$json" 2>/dev/null || echo null)
  else
    usage=$(jq -c '.usageMetadata // .error' <<<"$json" 2>/dev/null || echo null)
  fi
  jq -cn --arg t "$t" --argjson i "$i" --arg code "$code" --argjson usage "$usage" \
    '{t:$t, i:$i, http:$code, usage:$usage}' | tee -a "$out/raw_usage.jsonl"
  [ "$i" -lt "$n" ] && sleep "$gap"
done
