#!/usr/bin/env bash
set -uo pipefail

hook_directory="$(cd "$(dirname "$0")/../hooks" && pwd)"
failures=0

expect_printed() {
  local description="$1" pattern="$2" output="$3"
  if printf '%s' "$output" | grep -q "$pattern"; then
    echo "PASS: $description"
  else
    echo "FAIL: $description"
    failures=$((failures + 1))
  fi
}

expect_not_printed() {
  local description="$1" pattern="$2" output="$3"
  if printf '%s' "$output" | grep -q "$pattern"; then
    echo "FAIL: $description"
    failures=$((failures + 1))
  else
    echo "PASS: $description"
  fi
}

state_root="$(mktemp -d)"
trap 'rm -rf "$state_root"' EXIT
session_id="session-start-test"
gate_folder="$state_root/claude-verify-gate/$session_id"
mkdir -p "$gate_folder"

rules_output="$(cd / && printf '{"session_id":"%s"}' "$session_id" | TMPDIR="$state_root" "$hook_directory/session-start.sh" 2>&1)"

expect_printed "prints the comments rule" "No comments or docstrings in code" "$rules_output"
expect_printed "prints the naming rule" "Names: at least 3 characters" "$rules_output"
expect_printed "prints the naming escape hatch" "naming-allowlist.txt" "$rules_output"
expect_printed "prints the red step" "write one failing test, run it" "$rules_output"
expect_printed "prints the rule against editing tests to pass" "Never edit a test to make it pass" "$rules_output"
expect_printed "prints the test command pin" ".claude/tdd.json" "$rules_output"
expect_not_printed "prints no errors" "No such file" "$rules_output"
if [ -d "$gate_folder" ]; then
  echo "FAIL: clears the session's verify gate state"
  failures=$((failures + 1))
else
  echo "PASS: clears the session's verify gate state"
fi

[ "$failures" -eq 0 ] || { echo "$failures failure(s)"; exit 1; }
echo "all passed"
