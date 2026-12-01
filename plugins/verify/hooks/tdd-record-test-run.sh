#!/usr/bin/env bash
set -uo pipefail

source "$(dirname "$0")/tdd-lib.sh"
source "$(dirname "$0")/verification-cache.sh"

payload="$(cat)" || exit 0
{
  IFS= read -r session_id
  IFS= read -r project_directory
  IFS= read -r event_name
  IFS= read -r exit_code
  IFS= read -r interrupted
  IFS= read -r command_text
  response_output="$(cat)"
} < <(printf '%s' "$payload" | jq -r '
  (.session_id // ""), (.cwd // ""), (.hook_event_name // ""),
  ((.tool_response | objects | (.exit_code // .exitCode)) // "" | tostring),
  ((.tool_response | objects | .interrupted) // false | tostring),
  ((.tool_input.command // "") | gsub("\n"; " ")),
  (if (.tool_response|type)=="object" then ((.tool_response.stdout // "") + "\n" + (.tool_response.stderr // "") + "\n" + (.tool_response.llmContent // "" | tostring) + "\n" + (.tool_response.returnDisplay // "" | tostring)) else (.tool_response // "" | tostring) end)
' 2>/dev/null) || exit 0
[ -n "$session_id" ] && [ -n "$command_text" ] || exit 0

if [ "$event_name" = "PostToolUseFailure" ] || [ "$interrupted" = "true" ]; then
  result="fail"
elif [[ "$exit_code" =~ ^[0-9]+$ ]]; then
  if [ "$exit_code" -eq 0 ]; then result="pass"; else result="fail"; fi
elif tdd_output_indicates_failure "$response_output"; then
  result="fail"
else
  result="pass"
fi

if tdd_command_is_test_runner "$command_text"; then
  tdd_record_result "$session_id" "$result"
fi

if [ "$result" = "pass" ] && [ -n "$project_directory" ] && [ -d "$project_directory" ]; then
  repository_root="$(git -C "$project_directory" rev-parse --show-toplevel 2>/dev/null || true)"
  if [ -n "$repository_root" ]; then
    detected_test_command="$(tdd_detect_test_command "$project_directory" 2>/dev/null || true)"
    if [ -n "$detected_test_command" ] && printf '%s' "$command_text" | grep -qF -- "$detected_test_command"; then
      cache_path="$(verification_cache_path "$repository_root" "$detected_test_command" "$session_id" 2>/dev/null || true)"
      [ -n "$cache_path" ] && verification_save "$cache_path"
    fi
    if printf '%s' "$command_text" | grep -qE '(^|[;&|[:space:]])fallow[[:space:]]+audit\b'; then
      cache_path="$(verification_cache_path "$repository_root" "fallow audit --format compact" "$session_id" 2>/dev/null || true)"
      [ -n "$cache_path" ] && verification_save "$cache_path"
    fi
  fi
fi
exit 0
