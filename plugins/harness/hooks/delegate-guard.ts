import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { transcriptTail } from "./browser-check.ts";
import { GIT_OPTIONS, withoutQuotedText } from "./bash-guard.ts";
import { isClaudeLiteSession } from "./claude-lite.ts";
import {
  isRepositoryAgent,
  describeBlockedAgent,
} from "./repository-agents.ts";
import { deny, type HookEvent, type HookResult } from "./types.ts";

export const DEFAULT_DELEGATION_MODEL = "haiku";
export const DEFAULT_DELEGATION_POLICY = "balanced";
const LOOKUP_BUDGET = 20_000;
const WARNING_LINE = 10_000;
const SMALL_EDIT_LIMIT = 1_000;
const CUMULATIVE_EDIT_LIMIT = 2_000;
const MAX_MAIN_EDIT_FILES = 1;
const SCOUT_PROMPT_LIMIT = 1_500;
const SCOUT_AGENT = "harness:context-scout";
const WORKER_AGENT = "harness:worker";
const EDIT_TOOLS = ["Edit", "Write", "MultiEdit", "NotebookEdit"];
const LOOKUP_TOOLS = ["Read", "Grep", "Glob"];
const DELEGATION_TOOLS = ["Agent", "Task"];
const TOOL_BLOCK_MARK = '"tool_';
const MAX_TRANSCRIPT_BYTES = 10_000_000;
const LOOKUP_PROGRAMS = String.raw`cat|head|tail|less|more|bat|sed\s+-n|grep|rg|find|fd|ls|tree|git\s+${GIT_OPTIONS}(?:grep|log|diff|show|blame|ls-files)`;
const WRITES_INSTEAD_OF_READING = String.raw`(?!\s*(?:<<|>))`;
const LOOKUP_COMMAND = new RegExp(
  String.raw`(?:^|[;&(\n\`]|\|\|)\s*(?:\w+=\S*\s+)*(?:${LOOKUP_PROGRAMS})\b${WRITES_INSTEAD_OF_READING}`
);
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n[ \t]*\2\b/g;

export type DelegationPolicy = "balanced" | "strict" | "advisory";

export function resolveDelegationPolicy(): DelegationPolicy {
  const configured = (process.env.GUARDS_DELEGATE_POLICY ?? "").toLowerCase();
  if (configured === "strict") return "strict";
  if (configured === "selective" || configured === "advisory") {
    return "advisory";
  }
  return DEFAULT_DELEGATION_POLICY;
}

export function resolveDelegationModel(): string {
  return process.env.GUARDS_DELEGATE_MODEL || DEFAULT_DELEGATION_MODEL;
}

type TranscriptLine = {
  isSidechain?: boolean;
  message?: { content?: unknown };
};

type Tally = {
  spent: number;
  lookupIds: Set<string>;
  editedFiles: Set<string>;
  editedChars: number;
};

function isLookup(
  toolName: string | undefined,
  toolInput: Record<string, any> | undefined
): boolean {
  if (LOOKUP_TOOLS.includes(toolName ?? "")) return true;
  return (
    toolName === "Bash" &&
    LOOKUP_COMMAND.test(
      withoutQuotedText((toolInput?.command ?? "").replace(HEREDOC, "<<"))
    )
  );
}

function isAgentCall(event: HookEvent): boolean {
  return DELEGATION_TOOLS.includes(event.tool_name ?? "");
}

function isExempt(event: HookEvent): boolean {
  return (
    process.env.GUARDS_DELEGATE_GUARD === "0" ||
    isClaudeLiteSession(process.env.ANTHROPIC_BASE_URL) ||
    event.agent_id !== undefined
  );
}

function delegationProblem(event: HookEvent): HookResult {
  const input = event.tool_input ?? {};
  const agentType = input.subagent_type;
  if (!isRepositoryAgent(agentType)) {
    return deny(describeBlockedAgent(agentType));
  }
  const promptLength = String(input.prompt ?? "").length;
  if (agentType === SCOUT_AGENT && promptLength > SCOUT_PROMPT_LIMIT) {
    return deny(
      `The scout prompt is ${promptLength} characters; the limit is ${SCOUT_PROMPT_LIMIT}. Send only the question and the paths to start from.`
    );
  }
  const delegationModel = resolveDelegationModel();
  if (
    [SCOUT_AGENT, WORKER_AGENT].includes(agentType) &&
    delegationModel !== DEFAULT_DELEGATION_MODEL &&
    input.model !== delegationModel
  ) {
    return deny(
      `GUARDS_DELEGATE_MODEL is "${delegationModel}". Name model: "${delegationModel}" on this ${agentType} call.`
    );
  }
  return null;
}

function orchestrationFolders(): string[] {
  const noteStores = ["handoffs", "project-notes", "small-plans", "brainstorm"];
  return [
    join(homedir(), ".claude"),
    ...noteStores.map((storeName) =>
      join(homedir(), ".local/share", storeName)
    ),
    tmpdir(),
    "/tmp",
    "/private/tmp",
  ];
}

function changedCharacters(edit: any): number {
  const oldString = edit?.old_string;
  const newString = edit?.new_string;
  if (typeof oldString !== "string" || typeof newString !== "string") {
    return Infinity;
  }
  return oldString.length + newString.length;
}

function editSizeOf(
  toolName: string | undefined,
  input: Record<string, any>
): number {
  if (toolName === "Write") {
    return typeof input.content === "string" ? input.content.length : Infinity;
  }
  if (toolName === "NotebookEdit") return Infinity;
  const edits = toolName === "MultiEdit" ? input.edits : [input];
  if (!Array.isArray(edits) || edits.length === 0) return Infinity;
  return edits.reduce((sum, edit) => sum + changedCharacters(edit), 0);
}

function targetEditPath(input: Record<string, any> | undefined): string {
  return String(input?.file_path ?? input?.notebook_path ?? "");
}

function isOrchestrationPath(filePath: string): boolean {
  return orchestrationFolders().some((folder) =>
    filePath.startsWith(`${folder}/`)
  );
}

function isProjectEditCall(
  toolName: string | undefined,
  input: Record<string, any> | undefined
): boolean {
  if (!EDIT_TOOLS.includes(toolName ?? "")) return false;
  const filePath = targetEditPath(input);
  return !isOrchestrationPath(filePath);
}

function editViolationReason(
  event: HookEvent,
  policy: DelegationPolicy,
  tally: Tally
): string | null {
  if (!isProjectEditCall(event.tool_name, event.tool_input)) return null;
  const input = event.tool_input ?? {};
  const filePath = targetEditPath(input);
  const size = editSizeOf(event.tool_name, input);
  const limit = SMALL_EDIT_LIMIT.toLocaleString("en-US");

  if (policy === "strict") {
    if (event.tool_name === "Write" || size > SMALL_EDIT_LIMIT) {
      return `The main session makes only one Edit or MultiEdit of up to ${limit} changed characters (old and new strings together) to a project file. Send edits over ${limit} changed characters, and every Write, to ${WORKER_AGENT} through the Agent tool: the files, the exact change and the check to run. Blocked: ${event.tool_name} of ${filePath}.`;
    }
  } else if (size > SMALL_EDIT_LIMIT) {
    return `The main session only makes small single-file tweaks (up to ${limit} changed characters). Delegate larger edits and new file writes to ${WORKER_AGENT} through the Agent tool: the files, the exact change and the check to run. Blocked: ${event.tool_name} of ${filePath}.`;
  }

  const nextFiles = new Set(tally.editedFiles);
  if (filePath) nextFiles.add(filePath);
  if (nextFiles.size > MAX_MAIN_EDIT_FILES) {
    return `The main session already edited ${tally.editedFiles.size} project file(s) without delegating. Spawn ${WORKER_AGENT} through the Agent tool for multi-file changes with the remaining files, exact change and check to run. Blocked: ${event.tool_name} of ${filePath}.`;
  }

  const projectedChars = tally.editedChars + (Number.isFinite(size) ? size : 0);
  if (tally.editedChars > 0 && projectedChars > CUMULATIVE_EDIT_LIMIT) {
    const cumulativeLimit = CUMULATIVE_EDIT_LIMIT.toLocaleString("en-US");
    return `Main-session edits reached ${projectedChars.toLocaleString("en-US")} cumulative changed characters (limit ${cumulativeLimit}) since the last worker delegation. Spawn ${WORKER_AGENT} through the Agent tool for the remaining edits and checks. Blocked: ${event.tool_name} of ${filePath}.`;
  }

  return null;
}

function budgetReason(spent: number): string {
  return `${spent} characters read or searched since the last Haiku delegation; the budget is ${LOOKUP_BUDGET}. Send the remaining lookups to ${SCOUT_AGENT} through the Agent tool.`;
}

function budgetWarning(spent: number): HookResult {
  return {
    output: {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        additionalContext: `Lookups have used ${spent} of ${LOOKUP_BUDGET} characters; at the budget the next one is denied. Send further multi-file lookups to ${SCOUT_AGENT}.`,
      },
    },
  };
}

function parseLine(line: string): TranscriptLine | undefined {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

function resetTally(tally: Tally): void {
  tally.spent = 0;
  tally.lookupIds.clear();
  tally.editedFiles.clear();
  tally.editedChars = 0;
}

function resultSize(content: unknown): number {
  if (typeof content === "string") return content.length;
  if (!Array.isArray(content)) return 0;
  return content.reduce(
    (total, block) =>
      total + (typeof block?.text === "string" ? block.text.length : 0),
    0
  );
}

function isHaikuDelegation(block: any): boolean {
  return (
    DELEGATION_TOOLS.includes(block.name) &&
    ([DEFAULT_DELEGATION_MODEL, resolveDelegationModel()].includes(
      block.input?.model
    ) ||
      [SCOUT_AGENT, WORKER_AGENT].includes(block.input?.subagent_type))
  );
}

function applyToolUse(tally: Tally, block: any): void {
  if (isHaikuDelegation(block)) {
    resetTally(tally);
  } else if (isLookup(block.name, block.input)) {
    tally.lookupIds.add(block.id);
  } else if (isProjectEditCall(block.name, block.input)) {
    const filePath = targetEditPath(block.input);
    if (filePath) tally.editedFiles.add(filePath);
    const size = editSizeOf(block.name, block.input ?? {});
    if (Number.isFinite(size)) tally.editedChars += size;
  }
}

function applyBlock(tally: Tally, block: any): void {
  if (block?.type === "tool_use") {
    applyToolUse(tally, block);
  } else if (
    block?.type === "tool_result" &&
    tally.lookupIds.has(block.tool_use_id)
  ) {
    tally.spent += resultSize(block.content);
  }
}

function applyLine(tally: Tally, line: TranscriptLine): void {
  const content = line.message?.content;
  if (Array.isArray(content)) {
    for (const block of content) applyBlock(tally, block);
  }
}

function tallyTranscript(transcript: string): Tally {
  const tally: Tally = {
    spent: 0,
    lookupIds: new Set(),
    editedFiles: new Set(),
    editedChars: 0,
  };
  for (const text of transcript.split("\n")) {
    const line = text.includes(TOOL_BLOCK_MARK) ? parseLine(text) : undefined;
    if (line && line.isSidechain !== true) applyLine(tally, line);
  }
  return tally;
}

function needsTranscript(event: HookEvent): boolean {
  const policy = resolveDelegationPolicy();
  return (
    policy !== "advisory" &&
    !isExempt(event) &&
    !isAgentCall(event) &&
    (isLookup(event.tool_name, event.tool_input) ||
      isProjectEditCall(event.tool_name, event.tool_input))
  );
}

export function decideDelegation(
  event: HookEvent,
  transcript: string
): HookResult {
  if (isExempt(event)) return null;
  if (isAgentCall(event)) return delegationProblem(event);
  const policy = resolveDelegationPolicy();
  if (policy === "advisory") return null;

  const tally = tallyTranscript(transcript);
  const editProblem = editViolationReason(event, policy, tally);
  if (editProblem) return deny(editProblem);

  if (!isLookup(event.tool_name, event.tool_input)) return null;
  if (tally.spent >= LOOKUP_BUDGET) return deny(budgetReason(tally.spent));
  return tally.spent >= WARNING_LINE ? budgetWarning(tally.spent) : null;
}

export function decideDelegationFromTranscript(
  event: HookEvent,
  maxBytes = MAX_TRANSCRIPT_BYTES
): HookResult {
  const path = event.transcript_path;
  const transcript =
    path && needsTranscript(event) ? transcriptTail(path, maxBytes) : "";
  return decideDelegation(event, transcript);
}
