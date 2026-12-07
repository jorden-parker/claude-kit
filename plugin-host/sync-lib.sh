#!/usr/bin/env bash

repository_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

exit_after_usage_request() {
  case "${2:-}" in -h | --help) echo "$1"; exit 0 ;; esac
}

require_commands() {
  local command_name
  for command_name in "$@"; do
    command -v "$command_name" >/dev/null || { echo "$command_name not found on PATH" >&2; exit 1; }
  done
}

select_plugin_folders() {
  plugin_folders=()
  sync_all_plugins=false
  if [ "$#" -eq 0 ]; then
    sync_all_plugins=true
    local manifest
    for manifest in "$repository_root"/plugins/*/.claude-plugin/plugin.json; do
      [ -f "$manifest" ] || continue
      plugin_folders+=("${manifest%/.claude-plugin/plugin.json}")
    done
    return
  fi
  local plugin_name plugin_folder
  for plugin_name in "$@"; do
    plugin_folder="$repository_root/plugins/$plugin_name"
    case "$plugin_name" in
      ''|-*|*[!a-z0-9-]*) ;;
      *)
        if [ -f "$plugin_folder/.claude-plugin/plugin.json" ]; then
          plugin_folders+=("$plugin_folder")
          continue
        fi ;;
    esac
    printf 'Unknown plugin: %s\nRun with --help for usage.\n' "$plugin_name" >&2
    exit 2
  done
}

read_plugin_name() {
  jq -r .name "$1/.claude-plugin/plugin.json"
}

uses_module_api() {
  [ -f "$1/hooks/hooks.json" ] && jq -e 'has("modules")' "$1/hooks/hooks.json" >/dev/null
}

uses_command_hooks() {
  [ -f "$1/hooks/hooks.json" ] && jq -e 'has("hooks")' "$1/hooks/hooks.json" >/dev/null
}

hosts_command_hooks() {
  case "$1" in
    pi | opencode | codex) uses_command_hooks "$2" ;;
    crush) [ -f "$2/portable-hooks/crush.json" ] ;;
    *) return 1 ;;
  esac
}

stage_plugin() {
  local target="$1" plugin_folder="$2" staged_folder="$3" output_style_exclude=(--exclude output-styles)
  local install_arguments=("${@:4}")
  case "$target" in crush | opencode | codex) output_style_exclude=() ;; esac
  mkdir -p "$staged_folder" || return
  rsync -a --delete --delete-excluded --exclude node_modules --exclude tests --exclude .git \
    ${output_style_exclude[@]+"${output_style_exclude[@]}"} "$plugin_folder/" "$staged_folder/" || return
  if [ "${#install_arguments[@]}" -gt 0 ] || [ "$target" = codex ] ||
    uses_module_api "$plugin_folder" || hosts_command_hooks "$target" "$plugin_folder"; then
    bun "$repository_root/plugin-host/build.ts" "$target" "$plugin_folder" "$staged_folder" \
      ${install_arguments[@]+"${install_arguments[@]}"}
  fi
}

PANES_STAY_NOTE="panes, autocomplete and composer fill stay in Claude Code"
failed_plugins=()

mark_failed() {
  echo "$1: FAILED${2:+. $2}"
  failed_plugins+=("$1")
}

remove_plugins_gone_from_repo() {
  local entry plugin_name
  for entry in "$staging_root"/*.files "$staging_root"/*/; do
    [ -e "$entry" ] || continue
    plugin_name="$(basename "${entry%/}" .files)"
    [ -f "$repository_root/plugins/$plugin_name/.claude-plugin/plugin.json" ] && continue
    remove_plugin "$plugin_name"
    rm -rf "${staging_root:?}/$plugin_name"
    echo "$plugin_name: removed, since it is no longer in this repo"
  done
}

sync_plugins() {
  if [ "$sync_all_plugins" = true ] && declare -F remove_plugin >/dev/null; then
    remove_plugins_gone_from_repo
  fi
  local plugin_folder
  for plugin_folder in ${plugin_folders[@]+"${plugin_folders[@]}"}; do sync_plugin "$plugin_folder"; done
  [ "${#failed_plugins[@]}" -eq 0 ] && return 0
  echo "Failed: ${failed_plugins[*]}" >&2
  exit 1
}
