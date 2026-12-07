#!/usr/bin/env bash
set -uo pipefail

repository_root="$(cd "$(dirname "$0")/.." && pwd)"
sync_script="$repository_root/sync-codex"
sandbox="$(mktemp -d)"
trap 'rm -rf "$sandbox"' EXIT
failures=0
codex_home="$sandbox/codex"
staging_root="$codex_home/claude-kit/plugins"

mkdir -p "$sandbox/bin" "$staging_root/retired"
cat > "$sandbox/bin/codex" <<'FAKE'
printf '%s\n' "$*" >> "$FAKE_COMMAND_LOG"
exit 0
FAKE
chmod +x "$sandbox/bin/codex"
: > "$sandbox/commands.log"

run_sync() { PATH="$sandbox/bin:$PATH" CODEX_HOME="$codex_home" FAKE_COMMAND_LOG="$sandbox/commands.log" bash "$sync_script" "$@" 2>&1; }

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
output_has() { grep -qF -- "$1" <<<"$output"; }
manifest_query() { jq -e "${@:2}" "$staging_root/$1/.codex-plugin/plugin.json" >/dev/null; }
skill_file() { echo "$staging_root/$1/skills/$2/SKILL.md"; }
json_query() { jq -e "$1" "$2" >/dev/null; }
frontmatter_count() { grep -c '^---$' "$1"; }

output="$(run_sync)"
expect "sync succeeds" test "$?" -eq 0

for plugin_folder in "$repository_root"/plugins/*/; do
  plugin_name="$(jq -r .name "$plugin_folder/.claude-plugin/plugin.json")"
  expect "$plugin_name gets a Codex manifest" manifest_query "$plugin_name" --arg name "$plugin_name" '.name == $name and (.version | length > 0)'
  expect "$plugin_name is added through codex" grep -qx "plugin add $plugin_name@claude-kit" "$sandbox/commands.log"
done

expect "the marketplace is written" json_query '.plugins | length > 0' "$codex_home/claude-kit/marketplace.json"
expect "the manifest author comes from the marketplace owner" manifest_query memory '.author.name | length > 0'
expect "a plugin with only command hooks lists them" manifest_query verify '.hooks == "./hooks/hooks.json"'
expect "its command hooks are kept" test -f "$staging_root/verify/hooks/hooks.json"
expect "context files become skills" test -f "$(skill_file verify verify-tdd)"
expect "an output style becomes a skill" test -f "$(skill_file harness harness-adhd)"
expect "an output style skill keeps its own description" grep -q 'leads with the answer' "$(skill_file harness harness-adhd)"
expect "a portable command becomes a skill" test -f "$(skill_file memory memory-handoff)"
expect "a command skill has one frontmatter block" test "$(frontmatter_count "$(skill_file memory memory-handoff)")" -eq 2
expect "a command skill keeps the command's description" grep -q 'Hand the work off to a fresh session' "$(skill_file memory memory-handoff)"
expect "a generated command becomes a skill" test -f "$(skill_file planner planner-small-plans)"
expect "a tool plugin gets an MCP server" json_query '.mcpServers.planner.args == ["${PLUGIN_ROOT}/plugin-host-server.mjs"]' "$staging_root/planner/.mcp.json"
expect "the MCP server bundle is built" test -f "$staging_root/planner/plugin-host-server.mjs"
expect "a plugin removed from the repo loses its staged copy" test ! -e "$staging_root/retired"
expect "a plugin removed from the repo is removed from codex" grep -qx "plugin remove retired@claude-kit" "$sandbox/commands.log"
expect "removal is reported" output_has "retired: removed"

: > "$sandbox/commands.log"
mkdir -p "$staging_root/retired"
output="$(run_sync memory)"
expect "syncing one plugin succeeds" test "$?" -eq 0
expect "syncing one plugin removes nothing" test -d "$staging_root/retired"
expect "syncing one plugin adds only that plugin" test "$(grep -c '^plugin add' "$sandbox/commands.log")" -eq 1

checkout="$sandbox/checkout"
mkdir -p "$checkout/plugins/retired" "$checkout/plugin-host" "$checkout/.claude-plugin"
echo 'leftover notes' > "$checkout/plugins/retired/notes.txt"
cp "$sync_script" "$checkout/sync-codex"
cp "$repository_root/plugin-host/sync-lib.sh" "$checkout/plugin-host/"
printf '%s\n' '{"name":"claude-kit","plugins":[]}' > "$checkout/.claude-plugin/marketplace.json"
sync_script="$checkout/sync-codex"
: > "$sandbox/commands.log"
output="$(run_sync)"
expect "full sync succeeds with only a manifestless directory in the checkout" test "$?" -eq 0
expect "a leftover source directory does not keep a retired plugin installed" \
  grep -qxF 'plugin remove retired@claude-kit' "$sandbox/commands.log"
expect "retirement keeps the leftover source files" test -f "$checkout/plugins/retired/notes.txt"

[ "$failures" -eq 0 ] || { echo "$failures failed"; exit 1; }
echo "all passed"
