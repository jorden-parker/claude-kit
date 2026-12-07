import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { deny, EDIT_TOOLS, type HookEvent, type HookResult } from "./types.ts";

type ReadEntry = {
  filePath: string;
  offset: number;
  limit: number;
  mtimeMs: number;
  turnNumber: number;
  outline: string;
  nudgeCount: number;
};

type SessionReadState = {
  turnCount: number;
  entries: ReadEntry[];
};

const DEFAULT_RECENT_WINDOW = 12;
const DEFAULT_MAX_SYMBOLS = 25;
const DEFAULT_UNBOUNDED_READ_LINES = 2000;
const MAX_OUTLINE_BYTES = 512 * 1024;
const MAX_STORED_ENTRIES = 120;

const SYMBOL_PATTERNS: RegExp[] = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|enum)\s+([A-Za-z0-9_]+)/,
  /^\s*(?:export\s+)?const\s+([A-Za-z0-9_]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z0-9_]+)\s*=>/,
  /^\s*(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(/,
  /^\s*class\s+([A-Za-z0-9_]+)/,
  /^\s*func\s+(?:\([^)]+\)\s*)?([A-Za-z0-9_]+)\s*\(/,
  /^\s*(?:pub\s+)?(?:async\s+)?(?:fn|struct|enum|trait|impl)\s+([A-Za-z0-9_]+)/,
];

function isReadDedupDisabled(): boolean {
  return (
    process.env.CLAUDE_KIT_READ_DEDUP === "0" ||
    process.env.CC_GOV_BYPASS === "1"
  );
}

function sanitizeSessionKey(sessionId: string): string {
  const cleaned = sessionId.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  return cleaned || "default";
}

export function resolveReadDedupDirectory(): string {
  if (process.env.CLAUDE_KIT_READ_DEDUP_DIR) {
    return process.env.CLAUDE_KIT_READ_DEDUP_DIR;
  }
  return join(process.env.HOME ?? homedir(), ".cache/guards/read-dedup");
}

function stateFilePath(sessionId: string, stateDirectory: string): string {
  return join(stateDirectory, `session-${sanitizeSessionKey(sessionId)}.json`);
}

function readSessionState(
  sessionId: string,
  stateDirectory: string
): SessionReadState {
  const path = stateFilePath(sessionId, stateDirectory);
  if (!existsSync(path)) return { turnCount: 0, entries: [] };
  try {
    const parsed = JSON.parse(
      readFileSync(path, "utf8")
    ) as Partial<SessionReadState>;
    return {
      turnCount: Number(parsed.turnCount ?? 0),
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return { turnCount: 0, entries: [] };
  }
}

function writeSessionState(
  sessionId: string,
  state: SessionReadState,
  stateDirectory: string
): void {
  mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  const trimmedEntries = state.entries.slice(-MAX_STORED_ENTRIES);
  writeFileSync(
    stateFilePath(sessionId, stateDirectory),
    JSON.stringify({ turnCount: state.turnCount, entries: trimmedEntries }),
    { mode: 0o600 }
  );
}

export function extractSymbolOutline(
  filePath: string,
  maxSymbols = DEFAULT_MAX_SYMBOLS
): string {
  if (!existsSync(filePath)) return "";
  try {
    const stats = statSync(filePath);
    if (!stats.isFile() || stats.size > MAX_OUTLINE_BYTES) return "";
    const lines = readFileSync(filePath, "utf8").split("\n");
    const symbols: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      if (SYMBOL_PATTERNS.some((pattern) => pattern.test(line))) {
        symbols.push(`L${i + 1}: ${line.trim().slice(0, 80)}`);
        if (symbols.length >= maxSymbols) break;
      }
    }
    return symbols.join("; ");
  } catch {
    return "";
  }
}

function normalizeOffset(rawOffset: unknown): number {
  const numeric = Number(rawOffset ?? 1);
  return Number.isFinite(numeric) && numeric >= 1 ? Math.floor(numeric) : 1;
}

function normalizeLimit(rawLimit: unknown): number {
  if (rawLimit === undefined || rawLimit === null) return -1;
  const numeric = Number(rawLimit);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : -1;
}

function doesEntryCoverRead(
  entry: ReadEntry,
  requestedOffset: number,
  requestedLimit: number
): boolean {
  const previousOffset = Math.max(1, entry.offset);
  const previousLimit = entry.limit;
  if (previousLimit === -1 && previousOffset === 1) {
    if (requestedLimit === -1 && requestedOffset === 1) return true;
    if (
      requestedLimit > 0 &&
      requestedOffset + requestedLimit - 1 <= DEFAULT_UNBOUNDED_READ_LINES
    ) {
      return true;
    }
    return false;
  }
  if (previousLimit > 0 && requestedLimit > 0) {
    return (
      requestedOffset >= previousOffset &&
      requestedOffset + requestedLimit <= previousOffset + previousLimit
    );
  }
  return false;
}

function readWindowSize(): number {
  const raw = process.env.CLAUDE_KIT_READ_DEDUP_WINDOW;
  if (!raw) return DEFAULT_RECENT_WINDOW;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_RECENT_WINDOW;
}

export function decideReadDedupPre(event: HookEvent): HookResult {
  if (isReadDedupDisabled() || event.tool_name !== "Read") return null;
  const input = event.tool_input ?? {};
  const rawPath = String(input.file_path ?? input.path ?? "");
  if (!rawPath || !existsSync(rawPath)) return null;

  let stats;
  try {
    stats = statSync(rawPath);
    if (!stats.isFile()) return null;
  } catch {
    return null;
  }

  const sessionId =
    event.session_id ?? process.env.CLAUDE_SESSION_ID ?? "default";
  const stateDirectory = resolveReadDedupDirectory();
  const state = readSessionState(sessionId, stateDirectory);
  const resolvedPath = resolve(rawPath);
  const requestedOffset = normalizeOffset(input.offset);
  const requestedLimit = normalizeLimit(input.limit);
  const minTurn = Math.max(0, state.turnCount - readWindowSize());

  let matchedIndex = -1;
  for (let i = state.entries.length - 1; i >= 0; i--) {
    const entry = state.entries[i]!;
    if (
      entry.filePath === resolvedPath &&
      entry.mtimeMs === stats.mtimeMs &&
      entry.turnNumber >= minTurn &&
      doesEntryCoverRead(entry, requestedOffset, requestedLimit)
    ) {
      matchedIndex = i;
      break;
    }
  }
  if (matchedIndex < 0) return null;

  const matched = state.entries[matchedIndex]!;
  if (matched.nudgeCount >= 1) return null;

  matched.nudgeCount += 1;
  writeSessionState(sessionId, state, stateDirectory);

  const turnsAgo = Math.max(1, state.turnCount - matched.turnNumber);
  const outlineNote = matched.outline ? `\nOutline: ${matched.outline}` : "";
  return deny(
    `[harness:read-dedup] You already read '${basename(resolvedPath)}' ${turnsAgo} tool call(s) ago and it has not changed on disk. Reuse your earlier context, request a different offset/limit, or retry the same Read if you truly need it.${outlineNote}`
  );
}

export function decideReadDedupPost(event: HookEvent): HookResult {
  if (isReadDedupDisabled()) return null;
  const sessionId =
    event.session_id ?? process.env.CLAUDE_SESSION_ID ?? "default";
  const stateDirectory = resolveReadDedupDirectory();
  const state = readSessionState(sessionId, stateDirectory);
  state.turnCount += 1;

  const toolName = event.tool_name ?? "";
  const input = event.tool_input ?? {};
  const rawPath = String(input.file_path ?? input.path ?? "");

  if (EDIT_TOOLS.includes(toolName)) {
    if (rawPath) {
      const resolvedPath = resolve(rawPath);
      state.entries = state.entries.filter(
        (entry) => entry.filePath !== resolvedPath
      );
    }
    writeSessionState(sessionId, state, stateDirectory);
    return null;
  }

  if (toolName === "Read" && rawPath && existsSync(rawPath)) {
    try {
      const stats = statSync(rawPath);
      if (stats.isFile()) {
        const resolvedPath = resolve(rawPath);
        state.entries.push({
          filePath: resolvedPath,
          offset: normalizeOffset(input.offset),
          limit: normalizeLimit(input.limit),
          mtimeMs: stats.mtimeMs,
          turnNumber: state.turnCount,
          outline: extractSymbolOutline(resolvedPath),
          nudgeCount: 0,
        });
      }
    } catch {}
  }

  writeSessionState(sessionId, state, stateDirectory);
  return null;
}

export function decideReadDedupPreCompact(event: HookEvent): HookResult {
  if (isReadDedupDisabled()) return null;
  const sessionId =
    event.session_id ?? process.env.CLAUDE_SESSION_ID ?? "default";
  const stateDirectory = resolveReadDedupDirectory();
  writeSessionState(sessionId, { turnCount: 0, entries: [] }, stateDirectory);
  return null;
}
