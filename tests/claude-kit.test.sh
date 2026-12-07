#!/usr/bin/env bash
set -uo pipefail

repository_root="$(cd "$(dirname "$0")/.." && pwd)"
update_script="$repository_root/claude-kit"
sandbox="$(mktemp -d)"
trap 'rm -rf "$sandbox"' EXIT
failures=0
claude_calls="$sandbox/claude-calls"
ledger_calls="$sandbox/ledger-calls"
link_directory="$sandbox/links"
state_directory="$sandbox/state"

mkdir -p "$sandbox/bin"
cat > "$sandbox/bin/claude" <<'STUB'
echo "$*" >> "$CLAUDE_CALLS"
case "$*" in
  "--model opusplan") printf '%s\n' "${CLAUDE_CODE_SUBAGENT_MODEL-unset}/${CLAUDE_CODE_SUBAGENT_MODEL_FORCE-unset}/${CLAUDE_CODE_SUBAGENT_EFFORT-unset}" ;;
  "plugin marketplace list --json") cat "$MARKETPLACES_JSON" ;;
  "plugin list --available --json") cat "$PLUGINS_JSON" ;;
  "plugin install harness@claude-kit --scope user") [ -z "${INSTALL_FAILS:-}" ] || exit 1 ;;
  "plugin install verify@claude-kit --scope user") [ -z "${INSTALL_FAILS:-}" ] || exit 1 ;;
  "plugin install memory@claude-kit --scope user") [ -z "${INSTALL_FAILS:-}" ] || exit 1 ;;
  "plugin install planner@claude-kit --scope user") [ -z "${INSTALL_FAILS:-}" ] || exit 1 ;;
  "plugin install root-cause@claude-kit --scope user") [ -z "${ROOT_CAUSE_INSTALL_FAILS:-}" ] || exit 1 ;;
  "plugin update broken@claude-kit --scope user") exit 1 ;;
  "plugin update harness@claude-kit --scope user")
    if [ -n "${HARNESS_UP_TO_DATE:-}" ]; then
      echo 'Plugin "harness" is already at the latest version.'
    else
      echo 'Plugin "harness" updated from 0.1.0 to 0.2.0 for scope user. Restart to apply changes.'
    fi ;;
  "plugin update memory@claude-kit --scope user"|"plugin update ponytail@ponytail --scope user")
    echo "Plugin is already at the latest version." ;;
esac
exit 0
STUB
chmod +x "$sandbox/bin/claude"

cat > "$sandbox/fake-ledger" <<'STUB'
echo "$*" >> "$LEDGER_CALLS"
[ -z "${LEDGER_FAILS:-}" ]
STUB
chmod +x "$sandbox/fake-ledger"

cat > "$sandbox/bin/git" <<'STUB'
echo "git $*" >> "$CLAUDE_CALLS"
[ -z "${GIT_PULL_FAILS:-}" ]
STUB
chmod +x "$sandbox/bin/git"

mkdir -p "$sandbox/sync" "$sandbox/harnesses" "$sandbox/tools"
for harness in qwen pi opencode crush codex; do
  cat > "$sandbox/sync/sync-$harness" <<STUB
echo "sync-$harness" >> "\$CLAUDE_CALLS"
echo "sync-$harness output"
[ "\${SYNC_FAILS:-}" != "$harness" ]
STUB
  chmod +x "$sandbox/sync/sync-$harness"
done
for harness in qwen pi; do
  : > "$sandbox/harnesses/$harness"
  chmod +x "$sandbox/harnesses/$harness"
done
ln -s "$(command -v jq)" "$sandbox/tools/jq"
system_path="$sandbox/tools:/usr/bin:/bin"

cat > "$sandbox/plugins.json" <<'JSON'
{
  "installed": [
    {"id": "memory@claude-kit", "scope": "user"},
    {"id": "ponytail@ponytail", "scope": "user"},
    {"id": "harness@claude-kit", "scope": "user"}
  ],
  "available": [
    {"pluginId": "draft-pr@claude-kit", "marketplaceName": "claude-kit"},
    {"pluginId": "vercel@claude-plugins-official", "marketplaceName": "claude-plugins-official"},
    {"pluginId": "new-plugin@claude-kit", "marketplaceName": "claude-kit"},
    {"pluginId": "other@claude-plugins-official", "marketplaceName": "claude-plugins-official"}
  ]
}
JSON

run_update() {
  : > "$claude_calls"
  : > "$ledger_calls"
  PATH="$sandbox/bin:$PATH" CLAUDE_CALLS="$claude_calls" PLUGINS_JSON="$sandbox/plugins.json" \
    MARKETPLACES_JSON="$sandbox/marketplaces.json" CLAUDE_KIT_LINK_DIR="$link_directory" \
    CLAUDE_KIT_LEDGER_COMMAND="$sandbox/fake-ledger" LEDGER_CALLS="$ledger_calls" \
    CLAUDE_KIT_SYNC_DIR="$sandbox/sync" CLAUDE_KIT_STATE_DIR="$state_directory" \
    CLAUDE_KIT_SHELL="zsh" CLAUDE_KIT_RC_FILE="$sandbox/zshrc" XDG_CONFIG_HOME="$sandbox/fish-config" \
    bash "$update_script" update 2>&1
}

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
called() { grep -qxF -- "$1" "$claude_calls"; }
not_called() { ! grep -qF -- "$1" "$claude_calls"; }
not_called_exactly() { ! grep -qxF -- "$1" "$claude_calls"; }
links_to() { [ "$(readlink "$link_directory/$1")" = "$2" ]; }
calls_in_order() {
  local first_line second_line
  first_line="$(grep -nxF -- "$1" "$claude_calls" | cut -d: -f1)"
  second_line="$(grep -nxF -- "$2" "$claude_calls" | cut -d: -f1)"
  [ -n "$first_line" ] && [ -n "$second_line" ] && [ "$first_line" -lt "$second_line" ]
}

echo '[]' > "$sandbox/marketplaces.json"
mkdir -p "$link_directory"
ln -s "$repository_root/claude-kit-update" "$link_directory/claude-kit-update"
ln -s "$repository_root/claude-kit-doctor" "$link_directory/claude-kit-doctor"
ln -s "$repository_root/notes-viewer/claude-notes" "$link_directory/claude-notes"
ln -s "$repository_root/agent-models/claude-agent-models" "$link_directory/claude-agent-models"
ln -s "$repository_root/plugins/harness/bin/claude-ledger" "$link_directory/claude-ledger"
ln -s /elsewhere/claude-kit-other "$link_directory/claude-kit-other"
output="$(run_update)"
status=$?
expect "a fresh machine exits 0" [ "$status" -eq 0 ]
expect "this checkout is pulled" called "git -C $repository_root pull --ff-only"
expect "the checkout is pulled before the marketplaces are updated" \
  calls_in_order "git -C $repository_root pull --ff-only" "plugin marketplace update claude-kit"
expect "a missing claude-kit marketplace is added from this checkout" called "plugin marketplace add $repository_root"
expect "the claude-kit marketplace is updated after the add" \
  calls_in_order "plugin marketplace add $repository_root" "plugin marketplace update claude-kit"
expect "plugins are updated after the marketplaces" \
  calls_in_order "plugin marketplace update claude-kit" "plugin update memory@claude-kit --scope user"
expect "other marketplaces are not updated" not_called_exactly "plugin marketplace update"
expect "installed plugins of other marketplaces are not updated" not_called "plugin update ponytail@ponytail"
expect "an available claude-kit plugin that is not installed is not updated" not_called "plugin update new-plugin@claude-kit"
expect "an available claude-kit plugin that is not installed is never installed" not_called "plugin install new-plugin@claude-kit"
expect "root-cause, added to claude-kit after the install, is installed for the user" called "plugin install root-cause@claude-kit --scope user"
expect "root-cause is installed after the installed plugins are updated" \
  calls_in_order "plugin update harness@claude-kit --scope user" "plugin install root-cause@claude-kit --scope user"
expect "the added plugin is named" grep -qF "Installed root-cause, new in claude-kit" <<<"$output"
expect "an available plugin of another marketplace is not installed" not_called "plugin install other@claude-plugins-official"
for retired_command in claude-notes claude-agent-models claude-ledger; do
  expect "the $retired_command link from before the rename is removed" [ ! -L "$link_directory/$retired_command" ]
done
expect "the removal of claude-agent-models names claude-kit agent-models" grep -qF "use claude-kit agent-models instead" <<<"$output"
expect "claude-kit is linked onto the PATH folder" links_to claude-kit "$repository_root/claude-kit"
expect "the claude-kit-update link from before the rename is removed" [ ! -L "$link_directory/claude-kit-update" ]
expect "the claude-kit-doctor link from before the rename is removed" [ ! -L "$link_directory/claude-kit-doctor" ]
expect "the removal names the new command" grep -qF "use claude-kit doctor instead" <<<"$output"
expect "a link that points elsewhere is left alone" links_to claude-kit-other /elsewhere/claude-kit-other

echo '[{"name": "claude-kit"}]' > "$sandbox/marketplaces.json"
output="$(run_update)"
expect "a second run exits 0" [ $? -eq 0 ]
expect "an existing marketplace is not added again" not_called "plugin marketplace add"
expect "root-cause is added once, so a second run does not install it again" not_called "plugin install root-cause@claude-kit"
expect "existing links are kept" links_to claude-kit "$repository_root/claude-kit"

rm "$link_directory/claude-kit"
echo "my own script" > "$link_directory/claude-kit"
output="$(run_update)"
expect "a file of the user's own at a link path is left alone" grep -qx "my own script" "$link_directory/claude-kit"
expect "a file left alone is reported" grep -qF "$link_directory/claude-kit" <<<"$output"

sed -i.bak 's/"memory@claude-kit"/"broken@claude-kit"/' "$sandbox/plugins.json"
output="$(run_update)"
status=$?
expect "a failed plugin update exits 1" [ "$status" -eq 1 ]
expect "the other plugins are still updated after a failure" called "plugin update harness@claude-kit --scope user"
expect "the failed plugin is named" grep -qF "broken@claude-kit" <<<"$output"

sed -i.bak 's/"broken@claude-kit"/"memory@claude-kit"/' "$sandbox/plugins.json"
output="$(GIT_PULL_FAILS=1 run_update)"
status=$?
expect "a failed pull exits 1" [ "$status" -eq 1 ]
expect "the plugins are still updated after a failed pull" called "plugin update memory@claude-kit --scope user"
expect "the failed pull is named" grep -qF "Failed: pull $repository_root" <<<"$output"

output="$(run_update)"
status=$?
expect "an updated plugin exits 0" [ "$status" -eq 0 ]
expect "an updated plugin is recorded as a fix once" [ "$(grep -c '' "$ledger_calls")" -eq 1 ]
expect "the fix names the update from and to versions" grep -qF -- "--fixed claude-kit update: harness 0.1.0 to 0.2.0" "$ledger_calls"
expect "the output names the updated plugin and its versions" grep -qxF "Updated harness from 0.1.0 to 0.2.0" <<<"$output"
expect "the output leaves out plugins that were not updated" [ -z "$(grep -F memory <<<"$output")" ]
expect "the output leaves out the per-plugin progress lines" [ -z "$(grep -E '^Updating .+@' <<<"$output")" ]

output="$(LEDGER_FAILS=1 run_update)"
status=$?
expect "a failed fix record exits 1" [ "$status" -eq 1 ]
expect "a failed fix record is named" grep -qF "Failed: record the update" <<<"$output"

output="$(HARNESS_UP_TO_DATE=1 run_update)"
status=$?
expect "a run with no plugin update exits 0" [ "$status" -eq 0 ]
expect "a run with no plugin update records no fix" [ ! -s "$ledger_calls" ]

cat > "$sandbox/plugins.json" <<'JSON'
{
  "installed": [
    {"id": "harness@claude-kit", "scope": "user"},
    {"id": "verify@claude-kit", "scope": "user"}
  ],
  "available": [
    {"pluginId": "verify@claude-kit", "marketplaceName": "claude-kit"},
    {"pluginId": "harness@claude-kit", "marketplaceName": "claude-kit"},
    {"pluginId": "planner@claude-kit", "marketplaceName": "claude-kit"}
  ]
}
JSON
output="$(run_update)"
status=$?
expect "installed plugins are updated only when installed" [ "$status" -eq 0 ]
expect "installed harness plugin is updated" called "plugin update harness@claude-kit --scope user"
expect "installed verify plugin is updated" called "plugin update verify@claude-kit --scope user"
expect "uninstalled planner plugin is not updated" not_called "plugin update planner@claude-kit"
expect "uninstalled planner plugin is not installed" not_called "plugin install planner@claude-kit"

run_profile() {
  local project_folder="$1" profile_name="$2"
  : > "$claude_calls"
  (cd "$project_folder" && PATH="$sandbox/bin:$PATH" CLAUDE_CALLS="$claude_calls" \
    bash "$update_script" profile "$profile_name" 2>&1)
}
plugin_setting() {
  jq -r --arg plugin "$2" '.enabledPlugins[$plugin]' "$1/.claude/settings.local.json"
}

project="$sandbox/project"
mkdir -p "$project/.claude"
echo '{"permissions": {"allow": ["Bash(ls:*)"]}, "enabledPlugins": {"memory@claude-kit": true, "guards@claude-kit": true, "ui-design@claude-kit": true}}' \
  > "$project/.claude/settings.local.json"

output="$(run_profile "$project" notes)"
status=$?
expect "the notes profile exits 0" [ "$status" -eq 0 ]
expect "notes turns the code plugins off" [ "$(plugin_setting "$project" verify@claude-kit)" = false ]
expect "notes turns draft-pr off" [ "$(plugin_setting "$project" draft-pr@claude-kit)" = false ]
expect "notes turns root-cause off" [ "$(plugin_setting "$project" root-cause@claude-kit)" = false ]
expect "notes removes retired plugin keys" [ "$(plugin_setting "$project" guards@claude-kit)" = null ]
expect "notes removes the key of ui-design, which left claude-kit" [ "$(plugin_setting "$project" ui-design@claude-kit)" = null ]
expect "notes turns the web plugins off" [ "$(plugin_setting "$project" vercel@claude-plugins-official)" = false ]
expect "a profile keeps the other plugin settings" [ "$(plugin_setting "$project" memory@claude-kit)" = true ]
expect "a profile keeps the other settings" [ "$(jq -r '.permissions.allow[0]' "$project/.claude/settings.local.json")" = "Bash(ls:*)" ]
expect "a profile pulls and updates nothing" [ ! -s "$claude_calls" ]
expect "a profile says where it wrote" grep -qF "$project/.claude/settings.local.json" <<<"$output"

run_profile "$project" code >/dev/null
expect "code turns the code plugins on" [ "$(plugin_setting "$project" verify@claude-kit)" = true ]
expect "code turns draft-pr on" [ "$(plugin_setting "$project" draft-pr@claude-kit)" = true ]
expect "code turns root-cause on" [ "$(plugin_setting "$project" root-cause@claude-kit)" = true ]
expect "code turns the web plugins off" [ "$(plugin_setting "$project" vercel@claude-plugins-official)" = false ]

fresh_project="$sandbox/fresh-project"
mkdir -p "$fresh_project"
run_profile "$fresh_project" web >/dev/null
expect "web turns the code plugins on in a project with no settings" [ "$(plugin_setting "$fresh_project" verify@claude-kit)" = true ]
expect "web turns the web plugins on" [ "$(plugin_setting "$fresh_project" vercel@claude-plugins-official)" = true ]
expect "web turns root-cause on" [ "$(plugin_setting "$fresh_project" root-cause@claude-kit)" = true ]

run_profile "$fresh_project" planning >/dev/null
expect "planning enables planner" [ "$(plugin_setting "$fresh_project" planner@claude-kit)" = true ]
expect "planning enables root-cause, which saves its larger fixes as small plans" [ "$(plugin_setting "$fresh_project" root-cause@claude-kit)" = true ]
expect "planning disables implementation gates" [ "$(plugin_setting "$fresh_project" verify@claude-kit)" = false ]
expect "planning disables draft-pr" [ "$(plugin_setting "$fresh_project" draft-pr@claude-kit)" = false ]
run_profile "$fresh_project" notes >/dev/null
expect "notes disables planning plugins" [ "$(plugin_setting "$fresh_project" planner@claude-kit)" = false ]
expect "notes keeps harness" [ "$(plugin_setting "$fresh_project" harness@claude-kit)" = true ]
expect "notes keeps memory" [ "$(plugin_setting "$fresh_project" memory@claude-kit)" = true ]

output="$(run_profile "$fresh_project" games)"
status=$?
expect "an unknown profile exits 2" [ "$status" -eq 2 ]
expect "an unknown profile names the three profiles" grep -qF "coding|ui|planning|notes" <<<"$output"

home_moved="$sandbox/home-moved"
mkdir -p "$home_moved/.claude/small-plans/alpha/set-one"
echo "kept" > "$home_moved/.claude/small-plans/alpha/set-one/01-step.md"
output="$(HOME="$home_moved" run_update)"
expect "an old small-plans folder moves when the new one is absent" [ "$(cat "$home_moved/.local/share/small-plans/alpha/set-one/01-step.md" 2>/dev/null)" = kept ]
expect "the old small-plans folder is gone after the move" [ ! -e "$home_moved/.claude/small-plans" ]
expect "the move is reported" grep -qxF "Moved small plans to ~/.local/share/small-plans" <<<"$output"

home_merge="$sandbox/home-merge"
mkdir -p "$home_merge/.claude/small-plans/alpha/set-old" "$home_merge/.claude/small-plans/beta/set-two" "$home_merge/.local/share/small-plans/alpha/set-new"
echo "old alpha" > "$home_merge/.claude/small-plans/alpha/set-old/01-step.md"
echo "beta" > "$home_merge/.claude/small-plans/beta/set-two/01-step.md"
echo "new alpha" > "$home_merge/.local/share/small-plans/alpha/set-new/01-step.md"
output="$(HOME="$home_merge" run_update)"
expect "a clashing project folder is left in the old folder" [ "$(cat "$home_merge/.claude/small-plans/alpha/set-old/01-step.md" 2>/dev/null)" = "old alpha" ]
expect "the clashing project keeps the new folder's files" [ "$(cat "$home_merge/.local/share/small-plans/alpha/set-new/01-step.md")" = "new alpha" ]
expect "a project folder with no clash moves into the new folder" [ "$(cat "$home_merge/.local/share/small-plans/beta/set-two/01-step.md" 2>/dev/null)" = beta ]
expect "the clash is reported" grep -qF "Left ~/.claude/small-plans/alpha: already in ~/.local/share/small-plans" <<<"$output"
expect "the old folder stays while it holds a clash" [ -d "$home_merge/.claude/small-plans" ]

home_override="$sandbox/home-override"
mkdir -p "$home_override/.claude/small-plans/alpha/set-one"
echo "kept" > "$home_override/.claude/small-plans/alpha/set-one/01-step.md"
HOME="$home_override" SMALL_PLANS_DIR="$sandbox/work-plans" run_update >/dev/null
expect "SMALL_PLANS_DIR set leaves the old small-plans folder where it is" [ "$(cat "$home_override/.claude/small-plans/alpha/set-one/01-step.md")" = kept ]
expect "SMALL_PLANS_DIR set creates no new small-plans folder" [ ! -e "$home_override/.local/share/small-plans" ]

home_moved="$sandbox/home-moved-handoffs"
mkdir -p "$home_moved/.claude/handoffs/alpha/set-one"
echo "kept" > "$home_moved/.claude/handoffs/alpha/set-one/01-step.md"
output="$(HOME="$home_moved" run_update)"
expect "an old handoffs folder moves when the new one is absent" [ "$(cat "$home_moved/.local/share/handoffs/alpha/set-one/01-step.md" 2>/dev/null)" = kept ]
expect "the old handoffs folder is gone after the move" [ ! -e "$home_moved/.claude/handoffs" ]
expect "the handoffs move is reported" grep -qxF "Moved handoffs to ~/.local/share/handoffs" <<<"$output"

home_merge="$sandbox/home-merge-handoffs"
mkdir -p "$home_merge/.claude/handoffs/alpha/set-old" "$home_merge/.claude/handoffs/beta/set-two" "$home_merge/.local/share/handoffs/alpha/set-new"
echo "old alpha" > "$home_merge/.claude/handoffs/alpha/set-old/01-step.md"
echo "beta" > "$home_merge/.claude/handoffs/beta/set-two/01-step.md"
echo "new alpha" > "$home_merge/.local/share/handoffs/alpha/set-new/01-step.md"
output="$(HOME="$home_merge" run_update)"
expect "a clashing handoffs project folder is left in the old folder" [ "$(cat "$home_merge/.claude/handoffs/alpha/set-old/01-step.md" 2>/dev/null)" = "old alpha" ]
expect "the clashing handoffs project keeps the new folder's files" [ "$(cat "$home_merge/.local/share/handoffs/alpha/set-new/01-step.md")" = "new alpha" ]
expect "a handoffs project folder with no clash moves into the new folder" [ "$(cat "$home_merge/.local/share/handoffs/beta/set-two/01-step.md" 2>/dev/null)" = beta ]
expect "the handoffs clash is reported" grep -qF "Left ~/.claude/handoffs/alpha: already in ~/.local/share/handoffs" <<<"$output"
expect "the old handoffs folder stays while it holds a clash" [ -d "$home_merge/.claude/handoffs" ]

home_loose="$sandbox/home-loose-handoffs"
mkdir -p "$home_loose/.claude/handoffs/.hidden" "$home_loose/.local/share/handoffs/alpha"
echo "note" > "$home_loose/.claude/handoffs/notes.md"
echo "dot" > "$home_loose/.claude/handoffs/.hidden/x.md"
echo "old index" > "$home_loose/.claude/handoffs/index.md"
echo "new index" > "$home_loose/.local/share/handoffs/index.md"
output="$(HOME="$home_loose" run_update)"
expect "merge moves loose top-level files" [ "$(cat "$home_loose/.local/share/handoffs/notes.md" 2>/dev/null)" = note ]
expect "merge moves top-level dot-folders" [ "$(cat "$home_loose/.local/share/handoffs/.hidden/x.md" 2>/dev/null)" = dot ]
expect "a clashing loose file is left and reported" grep -qF "Left ~/.claude/handoffs/index.md: already in ~/.local/share/handoffs" <<<"$output"
expect "a clashing loose file keeps the new folder's content" [ "$(cat "$home_loose/.local/share/handoffs/index.md")" = "new index" ]

expect "merge reports how many items were left" grep -qxF "Left 1 items in ~/.claude/handoffs" <<<"$output"

home_link="$sandbox/home-link-handoffs"
mkdir -p "$home_link/.claude" "$home_link/.local/share/handoffs/alpha"
ln -s "$home_link/.local/share/handoffs" "$home_link/.claude/handoffs"
output="$(HOME="$home_link" run_update)"
expect "a symlinked old folder is left alone" [ -L "$home_link/.claude/handoffs" ] && [ -d "$home_link/.local/share/handoffs/alpha" ]
expect "a symlinked old folder prints nothing" bash -c '! grep -q handoffs <<<"$1"' _ "$output"

home_override="$sandbox/home-override-handoffs"
mkdir -p "$home_override/.claude/handoffs/alpha/set-one"
echo "kept" > "$home_override/.claude/handoffs/alpha/set-one/01-step.md"
HOME="$home_override" HANDOFFS_DIR="$sandbox/work-handoffs" run_update >/dev/null
expect "HANDOFFS_DIR set leaves the old handoffs folder where it is" [ "$(cat "$home_override/.claude/handoffs/alpha/set-one/01-step.md")" = kept ]
expect "HANDOFFS_DIR set creates no new handoffs folder" [ ! -e "$home_override/.local/share/handoffs" ]

home_moved="$sandbox/home-moved-project-notes"
mkdir -p "$home_moved/.claude/project-notes/alpha/set-one"
echo "kept" > "$home_moved/.claude/project-notes/alpha/set-one/01-step.md"
output="$(HOME="$home_moved" run_update)"
expect "an old project-notes folder moves when the new one is absent" [ "$(cat "$home_moved/.local/share/project-notes/alpha/set-one/01-step.md" 2>/dev/null)" = kept ]
expect "the old project-notes folder is gone after the move" [ ! -e "$home_moved/.claude/project-notes" ]
expect "the project-notes move is reported" grep -qxF "Moved project notes to ~/.local/share/project-notes" <<<"$output"

home_merge="$sandbox/home-merge-project-notes"
mkdir -p "$home_merge/.claude/project-notes/alpha/set-old" "$home_merge/.claude/project-notes/beta/set-two" "$home_merge/.local/share/project-notes/alpha/set-new"
echo "old alpha" > "$home_merge/.claude/project-notes/alpha/set-old/01-step.md"
echo "beta" > "$home_merge/.claude/project-notes/beta/set-two/01-step.md"
echo "new alpha" > "$home_merge/.local/share/project-notes/alpha/set-new/01-step.md"
output="$(HOME="$home_merge" run_update)"
expect "a clashing project-notes project folder is left in the old folder" [ "$(cat "$home_merge/.claude/project-notes/alpha/set-old/01-step.md" 2>/dev/null)" = "old alpha" ]
expect "the clashing project-notes project keeps the new folder's files" [ "$(cat "$home_merge/.local/share/project-notes/alpha/set-new/01-step.md")" = "new alpha" ]
expect "a project-notes project folder with no clash moves into the new folder" [ "$(cat "$home_merge/.local/share/project-notes/beta/set-two/01-step.md" 2>/dev/null)" = beta ]
expect "the project-notes clash is reported" grep -qF "Left ~/.claude/project-notes/alpha: already in ~/.local/share/project-notes" <<<"$output"
expect "the old project-notes folder stays while it holds a clash" [ -d "$home_merge/.claude/project-notes" ]

home_override="$sandbox/home-override-project-notes"
mkdir -p "$home_override/.claude/project-notes/alpha/set-one"
echo "kept" > "$home_override/.claude/project-notes/alpha/set-one/01-step.md"
HOME="$home_override" PROJECT_NOTES_DIR="$sandbox/work-project-notes" run_update >/dev/null
expect "PROJECT_NOTES_DIR set leaves the old project-notes folder where it is" [ "$(cat "$home_override/.claude/project-notes/alpha/set-one/01-step.md")" = kept ]
expect "PROJECT_NOTES_DIR set creates no new project-notes folder" [ ! -e "$home_override/.local/share/project-notes" ]

home_moved="$sandbox/home-moved-brainstorm"
mkdir -p "$home_moved/.claude/brainstorm/alpha/set-one"
echo "kept" > "$home_moved/.claude/brainstorm/alpha/set-one/01-step.md"
output="$(HOME="$home_moved" run_update)"
expect "an old brainstorm folder moves when the new one is absent" [ "$(cat "$home_moved/.local/share/brainstorm/alpha/set-one/01-step.md" 2>/dev/null)" = kept ]
expect "the old brainstorm folder is gone after the move" [ ! -e "$home_moved/.claude/brainstorm" ]
expect "the brainstorm move is reported" grep -qxF "Moved brainstorm to ~/.local/share/brainstorm" <<<"$output"

home_merge="$sandbox/home-merge-brainstorm"
mkdir -p "$home_merge/.claude/brainstorm/alpha/set-old" "$home_merge/.claude/brainstorm/beta/set-two" "$home_merge/.local/share/brainstorm/alpha/set-new"
echo "old alpha" > "$home_merge/.claude/brainstorm/alpha/set-old/01-step.md"
echo "beta" > "$home_merge/.claude/brainstorm/beta/set-two/01-step.md"
echo "new alpha" > "$home_merge/.local/share/brainstorm/alpha/set-new/01-step.md"
output="$(HOME="$home_merge" run_update)"
expect "a clashing brainstorm project folder is left in the old folder" [ "$(cat "$home_merge/.claude/brainstorm/alpha/set-old/01-step.md" 2>/dev/null)" = "old alpha" ]
expect "the clashing brainstorm project keeps the new folder's files" [ "$(cat "$home_merge/.local/share/brainstorm/alpha/set-new/01-step.md")" = "new alpha" ]
expect "a brainstorm project folder with no clash moves into the new folder" [ "$(cat "$home_merge/.local/share/brainstorm/beta/set-two/01-step.md" 2>/dev/null)" = beta ]
expect "the brainstorm clash is reported" grep -qF "Left ~/.claude/brainstorm/alpha: already in ~/.local/share/brainstorm" <<<"$output"
expect "the old brainstorm folder stays while it holds a clash" [ -d "$home_merge/.claude/brainstorm" ]

home_override="$sandbox/home-override-brainstorm"
mkdir -p "$home_override/.claude/brainstorm/alpha/set-one"
echo "kept" > "$home_override/.claude/brainstorm/alpha/set-one/01-step.md"
HOME="$home_override" BRAINSTORM_DIR="$sandbox/work-brainstorm" run_update >/dev/null
expect "BRAINSTORM_DIR set leaves the old brainstorm folder where it is" [ "$(cat "$home_override/.claude/brainstorm/alpha/set-one/01-step.md")" = kept ]
expect "BRAINSTORM_DIR set creates no new brainstorm folder" [ ! -e "$home_override/.local/share/brainstorm" ]

echo '{"installed":[{"id":"guards@claude-kit","scope":"user"},{"id":"token-ledger@claude-kit","scope":"user"}]}' > "$sandbox/plugins.json"
INSTALL_FAILS=1 run_update >/dev/null
expect "failed replacement install is reported" [ "$?" -eq 1 ]
expect "failed install preserves the old plugins" not_called "plugin uninstall"
run_update >/dev/null
expect "retry installs harness once before retiring old plugins" calls_in_order "plugin install harness@claude-kit --scope user" "plugin uninstall guards@claude-kit --scope user"
expect "retry also retires token-ledger" called "plugin uninstall token-ledger@claude-kit --scope user"
expect "harness is installed only once across multiple retired plugins" [ "$(grep -cxF "plugin install harness@claude-kit --scope user" "$claude_calls")" -eq 1 ]
echo '{"installed":[{"id":"guards@claude-kit","scope":"user"},{"id":"harness@claude-kit","scope":"user"}]}' > "$sandbox/plugins.json"
run_update >/dev/null
expect "existing harness updates before retiring old plugin" calls_in_order "plugin update harness@claude-kit --scope user" "plugin uninstall guards@claude-kit --scope user"
expect "existing harness avoids reinstall" not_called "plugin install"

echo '{"installed":[{"id":"harness@claude-kit","scope":"user"}]}' > "$sandbox/plugins.json"
output="$(PATH="$sandbox/harnesses:$system_path" run_update)"
status=$?
expect "a run with two other harnesses exits 0" [ "$status" -eq 0 ]
expect "the plugins are synced into Qwen Code when qwen is installed" called "sync-qwen"
expect "the plugins are synced into pi when pi is installed" called "sync-pi"
expect "a harness that is not installed is not synced" not_called "sync-opencode"
expect "a second harness that is not installed is not synced" not_called "sync-crush"
expect "the harnesses are synced after the Claude Code plugins are updated" \
  calls_in_order "plugin update harness@claude-kit --scope user" "sync-qwen"
expect "each synced harness is named" grep -qxF "Syncing the plugins into pi" <<<"$output"
expect "the output of a sync that worked is left out" [ -z "$(grep -F "sync-pi output" <<<"$output")" ]

output="$(PATH="$sandbox/harnesses:$system_path" SYNC_FAILS=qwen run_update)"
status=$?
expect "a failed sync exits 1" [ "$status" -eq 1 ]
expect "the failed sync is named" grep -qF "Failed: sync qwen" <<<"$output"
expect "the output of the failed sync is shown" grep -qF "sync-qwen output" <<<"$output"
expect "the other harnesses are still synced after a failure" called "sync-pi"

output="$(PATH="$system_path" run_update)"
status=$?
expect "a machine with no other harness exits 0" [ "$status" -eq 0 ]
expect "a machine with no other harness syncs nothing" not_called "sync-"
expect "the tools that are not installed are named as not synced" grep -qxF "Not on the PATH, so not synced: qwen pi opencode crush codex" <<<"$output"

output="$(PATH="$sandbox/harnesses:$system_path" run_update)"
expect "only the missing tools are named as not synced" grep -qxF "Not on the PATH, so not synced: opencode crush codex" <<<"$output"

copied_checkout="$sandbox/copied-checkout"
mkdir -p "$copied_checkout"
cp "$update_script" "$copied_checkout/claude-kit"
cat > "$sandbox/bin/git" <<'STUB'
echo "git $*" >> "$CLAUDE_CALLS"
if [ -n "${PULL_CHANGES_SCRIPT:-}" ] && [ ! -e "$PULL_CHANGES_SCRIPT.pulled" ]; then
  : > "$PULL_CHANGES_SCRIPT.pulled"
  cp "$PULL_CHANGES_SCRIPT" "$PULL_CHANGES_SCRIPT.new"
  echo 'echo "the pulled script ran"' >> "$PULL_CHANGES_SCRIPT.new"
  mv "$PULL_CHANGES_SCRIPT.new" "$PULL_CHANGES_SCRIPT"
fi
STUB
update_script="$copied_checkout/claude-kit"
output="$(PULL_CHANGES_SCRIPT="$update_script" run_update)"
status=$?
expect "a pull that changes claude-kit exits 0" [ "$status" -eq 0 ]
expect "the pulled claude-kit takes over the run" grep -qxF "the pulled script ran" <<<"$output"
expect "the takeover is announced" grep -qF "claude-kit itself changed" <<<"$output"
expect "the plugins are updated once, by the pulled script" [ "$(grep -cxF "plugin marketplace update claude-kit" "$claude_calls")" -eq 1 ]
mkdir -p "$copied_checkout/.pi"
echo '{"packages":["claude-kit/handoff"]}' > "$copied_checkout/.pi/settings.json"
output="$(run_update)"
status=$?
expect "a checkout that still has project-level pi settings exits 1" [ "$status" -eq 1 ]
expect "the leftover project-level pi settings are named with what to do" \
  grep -qxF "Failed: delete $(cd "$copied_checkout" && pwd -P)/.pi: inside this checkout pi runs its old packages instead of the updated ones" <<<"$output"
output="$(bash "$repository_root/claude-kit" 2>&1)"
expect "claude-kit with no command exits 2" [ $? -eq 2 ]
expect "claude-kit with no command lists its commands" grep -qE "^  update +" <<<"$output"
output="$(bash "$repository_root/claude-kit" help 2>&1)"
expect "claude-kit help exits 0" [ $? -eq 0 ]
expect "claude-kit help lists doctor" grep -qE "^  doctor +" <<<"$output"

update_script="$repository_root/claude-kit-update"
output="$(PATH="$sandbox/bin:$PATH" CLAUDE_CALLS="$claude_calls" PLUGINS_JSON="$sandbox/plugins.json" \
  MARKETPLACES_JSON="$sandbox/marketplaces.json" CLAUDE_KIT_LINK_DIR="$link_directory" \
  CLAUDE_KIT_LEDGER_COMMAND="$sandbox/fake-ledger" LEDGER_CALLS="$ledger_calls" \
  CLAUDE_KIT_SYNC_DIR="$sandbox/sync" CLAUDE_KIT_STATE_DIR="$state_directory" \
  CLAUDE_KIT_SHELL="zsh" CLAUDE_KIT_RC_FILE="$sandbox/zshrc" bash "$update_script" 2>&1)"
expect "the old claude-kit-update hands over to claude-kit update" grep -qF "Start a new Claude Code session" <<<"$output"

fake_tools="$sandbox/fake-tools"
for tool_path in notes-viewer/claude-notes agent-models/claude-agent-models plugins/harness/bin/claude-ledger plugins/harness/bin/statusline; do
  mkdir -p "$fake_tools/$(dirname "$tool_path")"
  printf '#!/usr/bin/env bash\necho "%s $*"\n' "$(basename "$tool_path")" > "$fake_tools/$tool_path"
  chmod +x "$fake_tools/$tool_path"
done
cp "$repository_root/claude-kit" "$fake_tools/claude-kit"
expect "claude-kit notes runs the notes viewer with its arguments" grep -qx "claude-notes small-plans" <<<"$(PATH="$system_path" bash "$fake_tools/claude-kit" notes small-plans)"
expect "claude-kit agent-models runs the agent model picker" grep -qx "claude-agent-models -list" <<<"$(PATH="$system_path" bash "$fake_tools/claude-kit" agent-models -list)"
expect "claude-kit ledger runs the token ledger" grep -qx "claude-ledger verify all" <<<"$(PATH="$system_path" bash "$fake_tools/claude-kit" ledger verify all)"
expect "claude-kit statusline runs the harness statusline" grep -qx "statusline " <<<"$(PATH="$system_path" bash "$fake_tools/claude-kit" statusline)"

opusplan_dry_output="$(PATH="$system_path" HOME="$sandbox" bash "$repository_root/claude-kit" opusplan --dry-run --budget 5 -- -p summarize)"
expect "opusplan dry-run has no subagent overrides" [ "${opusplan_dry_output#*CLAUDE_CODE_SUBAGENT_}" = "$opusplan_dry_output" ]
opusplan_launch() {
  PATH="$sandbox/bin:$system_path" CLAUDE_CALLS="$claude_calls" bash "$repository_root/claude-kit" opusplan
}
expect "opusplan leaves model and effort to the agent" [ "$(unset CLAUDE_CODE_SUBAGENT_MODEL CLAUDE_CODE_SUBAGENT_MODEL_FORCE CLAUDE_CODE_SUBAGENT_EFFORT; opusplan_launch)" = "unset/unset/unset" ]
expect "opusplan respects explicit subagent settings" [ "$(CLAUDE_CODE_SUBAGENT_MODEL=opus CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1 CLAUDE_CODE_SUBAGENT_EFFORT=high opusplan_launch)" = "opus/1/high" ]
expect "claude-kit opusplan dry-run passes opusplan and max-budget-usd in print mode" grep -qF "claude --model opusplan --max-budget-usd 5.00 -p summarize" <<<"$opusplan_dry_output"

opusplan_settings="$sandbox/user-settings.json"
echo '{"model":"work-custom","env":{"CLAUDE_CODE_USE_BEDROCK":"1"},"permissions":{"deny":["Read(./.env)"]}}' > "$opusplan_settings"
PATH="$system_path" CLAUDE_KIT_USER_SETTINGS="$opusplan_settings" bash "$repository_root/claude-kit" opusplan --apply --statusline --deny-reads >/dev/null
expect "claude-kit opusplan --apply preserves existing workplace model without --force" [ "$(jq -r .model "$opusplan_settings")" = "work-custom" ]
expect "claude-kit opusplan --apply preserves existing Bedrock env" [ "$(jq -r .env.CLAUDE_CODE_USE_BEDROCK "$opusplan_settings")" = "1" ]
expect "opusplan --apply leaves subagent routing unset" jq -e '.env | keys | all(startswith("CLAUDE_CODE_SUBAGENT_") | not)' "$opusplan_settings" >/dev/null
expect "claude-kit opusplan --apply writes statusLine command" jq -e '.statusLine.command | contains("plugins/harness/bin/statusline")' "$opusplan_settings" >/dev/null
expect "claude-kit opusplan --apply merges Read deny rules while keeping .env" jq -e '(.permissions.deny | index("Read(./.env)") != null) and (.permissions.deny | index("Read(./package-lock.json)") != null)' "$opusplan_settings" >/dev/null

state_directory="$sandbox/state-without-harness"
echo '{"installed":[{"id":"memory@claude-kit","scope":"user"}]}' > "$sandbox/plugins.json"
run_update >/dev/null
expect "root-cause is not installed on a machine without harness, whose agents it needs" not_called "plugin install root-cause@claude-kit"
echo '{"installed":[{"id":"memory@claude-kit","scope":"user"},{"id":"harness@claude-kit","scope":"user"}]}' > "$sandbox/plugins.json"
run_update >/dev/null
expect "root-cause is installed by the first run after harness arrives" called "plugin install root-cause@claude-kit --scope user"

state_directory="$sandbox/state-already-installed"
echo '{"installed":[{"id":"harness@claude-kit","scope":"user"},{"id":"root-cause@claude-kit","scope":"project","projectPath":"/elsewhere"}]}' > "$sandbox/plugins.json"
run_update >/dev/null
expect "root-cause installed by hand in any scope is not installed again" not_called "plugin install root-cause@claude-kit"
echo '{"installed":[{"id":"harness@claude-kit","scope":"user"}]}' > "$sandbox/plugins.json"
run_update >/dev/null
expect "root-cause uninstalled after that stays uninstalled" not_called "plugin install root-cause@claude-kit"

state_directory="$sandbox/state-failed-install"
output="$(ROOT_CAUSE_INSTALL_FAILS=1 run_update)"
status=$?
expect "a failed root-cause install exits 1" [ "$status" -eq 1 ]
expect "a failed root-cause install is named" grep -qF "Failed: install root-cause in user scope" <<<"$output"
run_update >/dev/null
expect "a failed root-cause install is tried again on the next run" called "plugin install root-cause@claude-kit --scope user"

state_directory="$sandbox/state-renamed"
mkdir -p "$state_directory"
echo diagnose > "$state_directory/added-plugins"
echo '{"installed":[{"id":"harness@claude-kit","scope":"user"},{"id":"diagnose@claude-kit","scope":"user"}]}' > "$sandbox/plugins.json"
run_update >/dev/null
expect "diagnose, the first name of root-cause, is replaced by it in the same scope" \
  calls_in_order "plugin install root-cause@claude-kit --scope user" "plugin uninstall diagnose@claude-kit --scope user"
expect "root-cause is installed once when it replaces diagnose" [ "$(grep -cxF "plugin install root-cause@claude-kit --scope user" "$claude_calls")" -eq 1 ]

echo '{"installed":[{"id":"harness@claude-kit","scope":"user"}]}' > "$sandbox/plugins.json"
run_update >/dev/null
expect "root-cause is not installed where diagnose was added and then uninstalled" not_called "plugin install root-cause@claude-kit"

state_directory="$sandbox/state-renamed-before-update"
echo '{"installed":[{"id":"harness@claude-kit","scope":"user"},{"id":"diagnose@claude-kit","scope":"project","projectPath":"'"$sandbox"'"}]}' > "$sandbox/plugins.json"
run_update >/dev/null
expect "diagnose installed by hand in a project is replaced there, and root-cause is not also installed for the user" \
  [ "$(grep -c "plugin install root-cause@claude-kit" "$claude_calls")" -eq 1 ]
expect "the replacement keeps the project scope" called "plugin install root-cause@claude-kit --scope project"

state_directory="$sandbox/state-removed-plugin"
echo '{"installed":[{"id":"harness@claude-kit","scope":"user"},{"id":"ui-design@claude-kit","scope":"project","projectPath":"'"$sandbox"'"}]}' > "$sandbox/plugins.json"
output="$(run_update)"
status=$?
expect "an update with ui-design installed exits 0" [ "$status" -eq 0 ]
expect "ui-design, which left claude-kit, is uninstalled in its own scope" called "plugin uninstall ui-design@claude-kit --scope project"
expect "ui-design is not updated before it is uninstalled" not_called "plugin update ui-design@claude-kit"
expect "the removal is named" grep -qxF "Removed ui-design: it is no longer part of claude-kit" <<<"$output"

zsh_completion="$(PATH="$system_path" bash "$repository_root/claude-kit" completion zsh)"
bash_completion="$(PATH="$system_path" bash "$repository_root/claude-kit" completion bash)"
expect "claude-kit completion zsh prints valid zsh syntax" zsh -n <<<"$zsh_completion"
expect "claude-kit completion bash prints valid bash syntax" bash -n <<<"$bash_completion"
for expected_cmd in update profile opusplan statusline completion doctor notes agent-models ledger sync; do
  expect "zsh completion lists $expected_cmd" grep -qF "'$expected_cmd:" <<<"$zsh_completion"
  expect "bash completion lists $expected_cmd" grep -qF "$expected_cmd" <<<"$bash_completion"
done

ln -s "$repository_root/claude-kit" "$sandbox/claude-kit"
for target in pi qwen opencode crush codex; do
  output="$(PATH=/usr/bin:/bin "$sandbox/claude-kit" sync "$target" --help)"
  expect "sync $target help works through the installed link without jq" [ "$?" -eq 0 ]
  expect "sync $target shows CLI usage" grep -qF "Usage: claude-kit sync $target " <<<"$output"
done
expect "sync without a host does not start a sync" test -n "$("$sandbox/claude-kit" sync 2>&1 | grep -F 'Usage: claude-kit sync')"
output="$("$sandbox/claude-kit" sync ../pi 2>&1)"
expect "sync rejects unknown hosts" [ "$?" -eq 2 ]

cat > "$sandbox/sync/sync-pi" <<'STUB'
printf '%s\n' "$PWD" "$@"
exit 7
STUB
for spelling in 'sync pi' sync-pi; do
  output="$(cd "$sandbox" && CLAUDE_KIT_SYNC_DIR="$sandbox/sync" "$sandbox/claude-kit" $spelling --local memory verify)"
  expect "$spelling preserves the script's exit status" [ "$?" -eq 7 ]
  expect "$spelling preserves the current folder and arguments" \
    [ "$output" = "$(printf '%s\n' "$(cd "$sandbox" && pwd)" --local memory verify)" ]
done

complete_in_bash() (
  source "$state_directory/completions/claude-kit.bash"
  COMP_WORDS=(claude-kit "$@")
  COMP_CWORD=$((${#COMP_WORDS[@]} - 1))
  COMPREPLY=()
  _claude_kit_complete
  printf '%s\n' ${COMPREPLY[@]+"${COMPREPLY[@]}"}
)
complete_in_zsh() {
  zsh -fc '
    source "$1"
    shift
    _arguments() { printf "%s\n" "$@"; }
    _describe() { printf "%s\n" "${hosts[@]}"; }
    _files() { :; }
    words=(claude-kit "$@")
    CURRENT=$#words
    _claude_kit
  ' zsh "$state_directory/completions/claude-kit.zsh" "$@"
}
expect "Bash completes the sync command" grep -qxF sync <<<"$(complete_in_bash syn)"
expect "Bash completes pi's local flag" grep -qxF -- --local <<<"$(complete_in_bash sync pi --l)"
expect "Bash completes plugin names after --local" grep -qxF memory <<<"$(complete_in_bash sync pi --local mem)"
expect "Zsh supplies the pi local flag" grep -qF -- '--local[' <<<"$(complete_in_zsh sync pi '')"
for target in pi qwen opencode crush codex; do
  expect "Bash completes the $target host" grep -qxF "$target" <<<"$(complete_in_bash sync "${target:0:2}")"
  expect "Zsh supplies the $target host" grep -q "^$target:" <<<"$(complete_in_zsh sync '')"
  expect "Bash completes plugin names for $target" grep -qxF memory <<<"$(complete_in_bash sync "$target" mem)"
  expect "Zsh supplies plugin names for $target" grep -qF memory <<<"$(complete_in_zsh sync "$target" mem)"
done
expect "Bash does not offer --local for Codex" [ -z "$(complete_in_bash sync codex --l)" ]
expect "Bash does not offer --local after a plugin" [ -z "$(complete_in_bash sync pi memory --l)" ]
expect "Zsh does not offer --local after a plugin" [ "$(complete_in_zsh sync pi memory --l | grep -cF -- '--local[')" -eq 0 ]
expect "claude-kit update writes cached zsh and bash completion files" test -f "$state_directory/completions/claude-kit.zsh" -a -f "$state_directory/completions/claude-kit.bash"
expect "claude-kit update wires shell completion once into rc file" [ "$(grep -cF "claude-kit.zsh" "$sandbox/zshrc")" -eq 1 ]
expect "the installed Zsh script registers completion without a shell framework" \
  zsh -fc 'source "$1" && [[ ${_comps[claude-kit]} == _claude_kit ]]' zsh "$sandbox/zshrc"

if command -v fish >/dev/null; then
  fish_file="$sandbox/fish-config/fish/completions/claude-kit.fish"

  expect "update installs Fish completion into XDG_CONFIG_HOME even with Zsh selected" test -f "$fish_file"
  expect "installed Fish completion has valid syntax" fish -n "$fish_file"
  complete_in_fish() {
    PATH="$sandbox:$PATH" XDG_CONFIG_HOME="$sandbox/fish-config" fish -c 'complete -C "$argv[1]"' -- "claude-kit $1" | cut -f1
  }
  expect "Fish completes the sync command" grep -qxF sync <<<"$(complete_in_fish syn)"
  for target in pi qwen opencode crush codex; do
    expect "Fish completes the $target host" grep -qxF "$target" <<<"$(complete_in_fish 'sync ')"
    expect "Fish completes plugin names for $target" grep -qxF memory <<<"$(complete_in_fish "sync $target mem")"
  done
  expect "Fish completes pi's local flag" grep -qxF -- --local <<<"$(complete_in_fish 'sync pi --l')"
  expect "Fish completes plugins after --local" grep -qxF memory <<<"$(complete_in_fish 'sync pi --local mem')"
  expect "Fish does not offer --local for Codex" [ "$(complete_in_fish 'sync codex --l' | grep -cxF -- --local)" -eq 0 ]
  expect "Fish does not offer --local after a plugin" [ "$(complete_in_fish 'sync pi memory --l' | grep -cxF -- --local)" -eq 0 ]
fi

[ "$failures" -eq 0 ] || exit 1
