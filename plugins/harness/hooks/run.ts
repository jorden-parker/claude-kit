import {
  appendFileSync,
  mkdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { decide as bashGuard } from "./bash-guard.ts";
import { decideFromTranscript as browserCheck } from "./browser-check.ts";
import { decide as bypassGuard } from "./bypass-guard.ts";
import { decideCiStatus as ciStatus } from "./ci-status.ts";
import { decide as commitGuard } from "./commit-guard.ts";
import { decide as commitMessageGuard } from "./commit-message-guard.ts";
import {
  decideCostGuardFailure as costGuardFailure,
  decideCostGuardPost as costGuardPost,
  decideCostGuardPre as costGuardPre,
} from "./cost-guard.ts";
import { decideDelegationFromTranscript as delegateGuard } from "./delegate-guard.ts";
import { decide as delegationRules } from "./delegation-rules.ts";
import { decide as bashTrim, pruneSavedOutputs } from "./bash-trim.ts";
import { decide as handbackTrim } from "./handback-trim.ts";
import {
  decideReadDedupPost as readDedupPost,
  decideReadDedupPre as readDedupPre,
  decideReadDedupPreCompact as readDedupPreCompact,
} from "./read-dedup.ts";
import { decide as readGuard } from "./read-guard.ts";
import { decide as reviewerGuard } from "./reviewer-guard.ts";
import { decideFromTranscript as selfCheck } from "./self-check.ts";
import { decideUncheckedFromTranscript as uncheckedGuard } from "./unchecked-guard.ts";
import type { HookEvent, HookResult, SavedOutput } from "./types.ts";

const MAX_LOG_BYTES = 5_000_000;

const HOOKS: Record<string, (event: HookEvent) => HookResult> = {
  "bash-guard": bashGuard,
  "bash-trim": bashTrim,
  "browser-check": browserCheck,
  "bypass-guard": bypassGuard,
  "ci-status": ciStatus,
  "commit-guard": commitGuard,
  "commit-message-guard": commitMessageGuard,
  "cost-guard-failure": costGuardFailure,
  "cost-guard-post": costGuardPost,
  "cost-guard-pre": costGuardPre,
  "delegate-guard": delegateGuard,
  "delegation-rules": delegationRules,
  "handback-trim": handbackTrim,
  "read-dedup-post": readDedupPost,
  "read-dedup-pre": readDedupPre,
  "read-dedup-precompact": readDedupPreCompact,
  "read-guard": readGuard,
  "reviewer-guard": reviewerGuard,
  "self-check": selfCheck,
  "unchecked-guard": uncheckedGuard,
};

export function hookLogPath(userHome: string): string {
  return join(userHome, ".cache/guards/hooks.log");
}

export function logLine(
  hook: string,
  event: HookEvent,
  result: HookResult,
  now: Date
): string | null {
  if (!result) return null;
  const output = result.output as SpecificOutput | undefined;
  const specific = output?.hookSpecificOutput as
    Record<string, string> | undefined;
  return JSON.stringify({
    time: now.toISOString(),
    hook,
    event: event.hook_event_name,
    tool: event.tool_name,
    session: event.session_id,
    decision:
      specific?.permissionDecision ??
      (output?.continue === false ? "stop" : undefined),
    reason: specific?.permissionDecisionReason ?? output?.stopReason,
    context: specific?.additionalContext,
    exitCode: result.exitCode,
    stderr: result.stderr,
    hiddenLines: result.hiddenLines,
  });
}

function crashLine(
  hook: string,
  event: HookEvent,
  error: unknown,
  now: Date
): string {
  return JSON.stringify({
    time: now.toISOString(),
    hook,
    event: event.hook_event_name,
    tool: event.tool_name,
    crashed: error instanceof Error ? error.message : String(error),
  });
}

function appendHookLog(line: string | null): void {
  if (!line) return;
  try {
    const path = hookLogPath(process.env.HOME ?? homedir());
    mkdirSync(dirname(path), { recursive: true });
    const logBytes = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
    if (logBytes > MAX_LOG_BYTES) renameSync(path, `${path}.1`);
    appendFileSync(path, `${line}\n`, { mode: 0o600 });
  } catch {}
}

function saveOutputs(savedOutputs: SavedOutput[] = []): void {
  try {
    if (savedOutputs.length > 0)
      pruneSavedOutputs(dirname(savedOutputs[0].path));
    for (const { path, text } of savedOutputs) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      writeFileSync(path, text, { mode: 0o600 });
    }
  } catch {}
}

async function readEvent(): Promise<HookEvent | undefined> {
  try {
    return JSON.parse(await Bun.stdin.text());
  } catch {
    return undefined;
  }
}

function emitResult(result: HookResult): number {
  if (result?.output) console.log(JSON.stringify(result.output));
  if (result?.stderr) console.error(result.stderr);
  return result?.exitCode ?? 0;
}

type SpecificOutput = {
  hookSpecificOutput?: Record<string, unknown>;
  decision?: string;
  continue?: boolean;
  stopReason?: string;
};

function isBlocking(result: HookResult): boolean {
  const output = result?.output as SpecificOutput | undefined;
  const decision = output?.hookSpecificOutput?.permissionDecision;
  return (
    (result?.exitCode ?? 0) !== 0 ||
    decision === "deny" ||
    decision === "ask" ||
    output?.decision === "block" ||
    output?.continue === false
  );
}

export function combineResults(results: HookResult[]): HookResult {
  const produced = results.filter((result) => result);
  const blocking = produced.find(isBlocking);
  if (blocking) return blocking;
  if (produced.length <= 1) return produced[0] ?? null;
  const contexts = produced
    .map(
      (result) =>
        (result?.output as SpecificOutput | undefined)?.hookSpecificOutput
          ?.additionalContext
    )
    .filter((context): context is string => typeof context === "string");
  const [first] = produced.filter((result) => result?.output);
  const firstOutput = (first?.output ?? {}) as SpecificOutput;
  const stderr = produced
    .map((result) => result?.stderr)
    .filter(Boolean)
    .join("\n");
  return {
    ...(first ?? {}),
    ...(first?.output
      ? {
          output: {
            ...firstOutput,
            hookSpecificOutput: {
              ...firstOutput.hookSpecificOutput,
              ...(contexts.length > 0
                ? { additionalContext: contexts.join("\n\n") }
                : {}),
            },
          },
        }
      : {}),
    ...(stderr ? { stderr } : {}),
    savedOutputs: produced.flatMap((result) => result?.savedOutputs ?? []),
  };
}

function runOne(name: string, event: HookEvent): HookResult {
  let result: HookResult;
  try {
    result = HOOKS[name]!(event);
  } catch (error) {
    appendHookLog(crashLine(name, event, error, new Date()));
    return null;
  }
  appendHookLog(logLine(name, event, result, new Date()));
  return result;
}

export async function runHook(names: string): Promise<number> {
  const hookNames = names.split(",").filter(Boolean);
  const unknownName = hookNames.find((name) => !HOOKS[name]);
  if (hookNames.length === 0 || unknownName !== undefined) {
    console.error(`guards: unknown hook ${unknownName ?? names}`);
    return 1;
  }
  const event = await readEvent();
  if (!event) return 0;
  let currentEvent: HookEvent = event;
  const results: HookResult[] = [];
  for (const name of hookNames) {
    const result = runOne(name, currentEvent);
    results.push(result);
    if (isBlocking(result)) break;
    const updatedInput = (result?.output as SpecificOutput | undefined)
      ?.hookSpecificOutput?.updatedInput;
    if (updatedInput && typeof updatedInput === "object") {
      currentEvent = {
        ...currentEvent,
        tool_input: updatedInput as Record<string, any>,
      };
    }
  }
  const combined = combineResults(results);
  saveOutputs(combined?.savedOutputs);
  return emitResult(combined);
}

if (import.meta.main) {
  process.exitCode = await runHook(process.argv[2] ?? "");
}
