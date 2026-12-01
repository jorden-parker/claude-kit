import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import {
  EDIT_TOOLS,
  SHELL_TOOL_NAMES,
  type HookEvent,
  type HookResult,
} from "./types.ts";

const UI_FILE = /\.(?:[jt]sx|vue|svelte|astro|html|css|scss|sass|less)$/;
const CONSOLE_TOOL = /^mcp__(?:playwright|claude-in-chrome)__.*console/;
const AGENT_BROWSER_CONSOLE = /\bagent-browser\b.*\b(?:console|errors)\b/;

type ToolUse = { name?: string; input?: Record<string, any> };

function toolUsesIn(line: string): ToolUse[] {
  try {
    const message = JSON.parse(line)?.message;
    const claudeUses = Array.isArray(message?.content)
      ? message.content.filter((block: any) => block?.type === "tool_use")
      : [];
    const qwenUses = Array.isArray(message?.parts)
      ? message.parts.flatMap((part: any) =>
          part?.functionCall
            ? [{ name: part.functionCall.name, input: part.functionCall.args }]
            : []
        )
      : [];
    return [...claudeUses, ...qwenUses];
  } catch {
    return [];
  }
}

const readsConsole = (use: ToolUse) =>
  CONSOLE_TOOL.test(use.name ?? "") ||
  (SHELL_TOOL_NAMES.includes(use.name ?? "") &&
    AGENT_BROWSER_CONSOLE.test(use.input?.command ?? ""));

const isPluginHooksModule = (path: string) =>
  basename(dirname(path)) === "hooks" &&
  existsSync(join(dirname(dirname(path)), ".claude-plugin"));

const editedUiFile = (use: ToolUse): string | null => {
  const path = use.input?.file_path;
  return EDIT_TOOLS.includes(use.name ?? "") &&
    UI_FILE.test(path ?? "") &&
    !isPluginHooksModule(path)
    ? path
    : null;
};

function uncheckedUiEdits(transcript: string): Set<string> {
  const edited = new Set<string>();
  for (const use of transcript.split("\n").flatMap(toolUsesIn)) {
    if (readsConsole(use)) edited.clear();
    const path = editedUiFile(use);
    if (path) edited.add(basename(path));
  }
  return edited;
}

const isOff = (event: HookEvent) =>
  process.env.GUARDS_BROWSER_CHECK !== "1" || event.stop_hook_active === true;

export function decide(event: HookEvent, transcript: string): HookResult {
  if (isOff(event)) return null;
  const files = [...uncheckedUiEdits(transcript)];
  if (files.length === 0) return null;
  return {
    exitCode: 2,
    stderr: `You edited ${files.join(", ")} but haven't checked it in a browser. Run: agent-browser open <url of the affected page>; agent-browser console; agent-browser errors --json; agent-browser screenshot <path>, then read the image. Fix what you find, then report the URL and what you saw. If agent-browser fails, say so plainly instead of claiming the change works.`,
  };
}

const MAX_TRANSCRIPT_BYTES = 20_000_000;

const readTails = new Map<string, string>();

export function transcriptTail(path: string, maxBytes: number): string {
  const { size, mtimeMs } = statSync(path);
  const key = `${maxBytes}:${size}:${mtimeMs}:${path}`;
  const cached = readTails.get(key);
  if (cached !== undefined) return cached;
  const tail = readTail(path, maxBytes);
  readTails.set(key, tail);
  return tail;
}

function readTail(path: string, maxBytes: number): string {
  const size = statSync(path).size;
  const start = Math.max(0, size - maxBytes);
  const descriptor = openSync(path, "r");
  try {
    const tailBytes = Buffer.alloc(size - start);
    readSync(descriptor, tailBytes, 0, tailBytes.length, start);
    return tailBytes.toString("utf8");
  } finally {
    closeSync(descriptor);
  }
}

export function decideFromTranscript(
  event: HookEvent,
  maxBytes = MAX_TRANSCRIPT_BYTES
): HookResult {
  if (!event.transcript_path || isOff(event)) return null;
  return decide(event, transcriptTail(event.transcript_path, maxBytes));
}
