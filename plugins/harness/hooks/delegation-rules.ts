import { isClaudeLiteSession } from "./claude-lite.ts";
import {
  DEFAULT_DELEGATION_MODEL,
  resolveDelegationModel,
  resolveDelegationPolicy,
} from "./delegate-guard.ts";
import type { HookEvent, HookResult } from "./types.ts";

function composeDelegationRules(delegationModel: string): string {
  const isDefaultModel = delegationModel === DEFAULT_DELEGATION_MODEL;
  const isAdvisoryPolicy = resolveDelegationPolicy() === "advisory";
  const otherAgentRule = isDefaultModel
    ? "- Name no model on an Agent call: each agent runs on the model its definition sets."
    : `- Every Agent call names model: \`"${delegationModel}"\`, including \`harness:context-scout\` and \`harness:worker\`.`;
  const compactRunnerPath = process.env.CLAUDE_PLUGIN_ROOT
    ? `${process.env.CLAUDE_PLUGIN_ROOT}/bin/compact-run`
    : "<harness-plugin-path>/bin/compact-run";
  const directWorkRule = isAdvisoryPolicy
    ? "- Handle a bounded task directly: targeted reads, edits, writes and verification."
    : "- Handle only a small single-file tweak (<=1,000 changed characters) directly. For larger edits/writes (>1,000 characters) or touching a second project file, spawn `harness:worker` immediately through the Agent tool with the files, exact change and check to run.";
  const scoutRule = isAdvisoryPolicy
    ? "- Send verbose research to harness:context-scout; ask for conclusions, evidence and path:line references rather than raw output."
    : "- Send multi-file research and codebase exploration to harness:context-scout (main-session lookups warn at 10,000 chars and are denied at 20,000 chars); ask for conclusions, evidence and path:line references rather than raw output.";
  const replyRule =
    process.env.GUARDS_UNCHECKED_GUARD === "0"
      ? []
      : [
          "- Check what your reply names before you send it. Keep a `Not checked:` line only for what cannot be checked from here, and say why.",
        ];
  const commitRule =
    process.env.GUARDS_COMMIT_MESSAGE_GUARD === "0"
      ? []
      : [
          "- A commit message is one lower-case conventional commit subject line, such as `fix(scope): deny a bare subject`, with no body. A trailer such as Co-Authored-By may stay.",
        ];
  return [
    "# Use the least expensive complete workflow",
    "",
    directWorkRule,
    scoutRule,
    "- Delegate well-specified implementation and its check together to harness:worker. Avoid writing a full implementation in the delegation prompt.",
    otherAgentRule,
    "- Resume the same worker for corrections when the host supports resume; otherwise send a concise correction with the previous result. Escalate ambiguous work rather than repeatedly restarting cheap workers.",
    "- Batch related work. Run checks yourself or through a worker and report their result. Ask the user only for steps requiring their credentials, device or interaction.",
    ...replyRule,
    ...commitRule,
    `- Long output is trimmed for you, with the full text saved to a file. A failing command is not trimmed: run a verbose check that may fail, such as a full test run, as bun ${compactRunnerPath} <command> [arguments...], which prints a short summary, saves the full log and keeps the exit status.`,
  ].join("\n");
}

export function decide(_event: HookEvent): HookResult {
  if (process.env.GUARDS_DELEGATE_GUARD === "0") return null;
  if (isClaudeLiteSession(process.env.ANTHROPIC_BASE_URL)) return null;
  return {
    output: {
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: composeDelegationRules(resolveDelegationModel()),
      },
    },
  };
}
