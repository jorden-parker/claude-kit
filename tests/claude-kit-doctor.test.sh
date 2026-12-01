#!/usr/bin/env bash
set -uo pipefail

repository_root="$(cd "$(dirname "$0")/.." && pwd)"
claude_kit="$repository_root/claude-kit"
fake_home="$(mktemp -d)"
trap 'rm -rf "$fake_home"' EXIT
failures=0

expect() {
  local description="$1"
  shift
  if "$@"; then
    echo "ok: $description"
  else
    echo "FAIL: $description"
    failures=$((failures + 1))
  fi
}

memory_version="$(jq -r .version "$repository_root/plugins/memory/.claude-plugin/plugin.json")"
mkdir -p "$fake_home/bin"
cat > "$fake_home/bin/claude" <<'STUB'
cat "$INSTALLED_JSON"
STUB
chmod +x "$fake_home/bin/claude"
jq -n --arg memory_version "$memory_version" '[
  {id: "memory@claude-kit", scope: "user", version: $memory_version},
  {id: "planner@claude-kit", scope: "user", version: "0.0.1"},
  {id: "planner@other", scope: "user", version: "9.9.9"}
]' > "$fake_home/installed.json"

run_doctor() { PATH="$fake_home/bin:$PATH" INSTALLED_JSON="$fake_home/installed.json" bash "$claude_kit" doctor 2>&1; }

output="$(run_doctor)"
status=$?
expect "a stale plugin makes the doctor exit 1" [ "$status" -eq 1 ]
expect "a plugin at the repository version is ok" grep -qE "^memory +[0-9.]+ +[0-9.]+ +ok$" <<<"$output"
expect "a plugin behind the repository is stale" grep -qE "^planner +[0-9.]+ +0\.0\.1 +stale$" <<<"$output"
expect "a plugin that is not installed says so" grep -qE "^draft-pr +[0-9.]+ +- +not installed$" <<<"$output"
expect "the summary counts the stale plugins" grep -qF "1 plugin differs from this checkout: run claude-kit update" <<<"$output"

echo "[]" > "$fake_home/installed.json"
output="$(run_doctor)"
expect "no installed plugins exits 0" [ $? -eq 0 ]
expect "no installed plugins lists every plugin as not installed" \
  grep -qE "^memory +[0-9.]+ +- +not installed$" <<<"$output"

[ "$failures" -eq 0 ] || exit 1
