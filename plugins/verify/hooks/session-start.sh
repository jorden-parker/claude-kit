#!/usr/bin/env bash
set -uo pipefail

hook_directory="$(dirname "$0")"
source "$hook_directory/tdd-lib.sh"

cat "$hook_directory/../context/code-style.md"
echo
cat "$hook_directory/../context/tdd.md"

payload="$(cat)" || exit 0
session_id="$(printf '%s' "$payload" | jq -r '.session_id // empty' 2>/dev/null)" || exit 0
[ -n "$session_id" ] || exit 0

rm -rf "$(tdd_state_directory "$session_id")" 2>/dev/null
safe_session_id="$(printf '%s' "$session_id" | tr -c 'A-Za-z0-9_-' '_')"
rm -rf "${TMPDIR:-/tmp}/claude-verify-gate/${safe_session_id}" 2>/dev/null
exit 0
