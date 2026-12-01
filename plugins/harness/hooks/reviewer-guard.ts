import { COMMAND_START, GIT_OPTIONS } from "./bash-guard.ts";
import {
  deny,
  SHELL_TOOL_NAMES,
  type HookEvent,
  type HookResult,
} from "./types.ts";

const REVIEWER_NAMES = ["reviewer", "small-plan-reviewer"];
const QUOTED_TEXT = /'[^']*'|"(?:[^"\\]|\\.)*"/g;
const START = String.raw`${COMMAND_START}(?:xargs\s+(?:-\S+\s+)*)?`;

const WRITE_PATTERNS = [
  new RegExp(
    String.raw`${START}(?:rm|rmdir|mv|cp|touch|mkdir|tee|chmod|chown|ln|truncate|dd)\b`
  ),
  new RegExp(String.raw`${START}sed\s+(?:-\S+\s+)*-i`),
  new RegExp(
    String.raw`${START}git\s+${GIT_OPTIONS}(?:commit|push|pull|fetch|add|rm|mv|reset|checkout|switch|restore|stash|rebase|merge|cherry-pick|revert|clean|tag|apply|am|branch\s+-[dDmM])\b`
  ),
  new RegExp(
    String.raw`${START}(?:npm|pnpm|yarn|bun|pip3?|uv|brew|cargo|go)\s+(?:install|add|i|remove|uninstall|get)\b`
  ),
  /(?<![\d&])>>?(?!\s*(?:&\d|\/dev\/null))/,
];

const isReviewer = (agentType: string | undefined) =>
  REVIEWER_NAMES.includes((agentType ?? "").split(":").pop() ?? "");

export function decide(event: HookEvent): HookResult {
  if (!SHELL_TOOL_NAMES.includes(event.tool_name ?? "")) return null;
  if (!isReviewer(event.agent_type)) return null;
  const command = String(event.tool_input?.command ?? "").replace(
    QUOTED_TEXT,
    "''"
  );
  if (!WRITE_PATTERNS.some((pattern) => pattern.test(command))) return null;
  return deny(
    "Reviewers are read-only: this command can change files or git state. Use read-only commands (git diff, git show, git log, grep, ls, sed -n) or run the check without writing."
  );
}
