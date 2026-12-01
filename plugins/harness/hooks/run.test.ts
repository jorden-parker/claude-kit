import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { deny } from "./types.ts";
import { combineResults, hookLogPath, logLine } from "./run.ts";

const now = new Date("2026-01-02T03:04:05.000Z");

test("logLine is null when the hook produced no result", () => {
  expect(logLine("bash-guard", {}, null, now)).toBeNull();
});

test("logLine records a deny result as one JSON line", () => {
  const event = { hook_event_name: "PreToolUse", tool_name: "Bash" };
  const line = logLine("bash-guard", event, deny("no"), now) as string;
  expect(line).not.toContain("\n");
  const parsed = JSON.parse(line);
  expect(parsed).toMatchObject({
    time: "2026-01-02T03:04:05.000Z",
    hook: "bash-guard",
    event: "PreToolUse",
    tool: "Bash",
  });
  expect(parsed).toMatchObject({ decision: "deny", reason: "no" });
});

test("logLine leaves out bash-trim's trimmed output", () => {
  const result = {
    output: {
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        updatedToolOutput: "secret stdout",
      },
    },
  };
  const line = logLine(
    "bash-trim",
    { tool_name: "Bash" },
    result,
    now
  ) as string;
  expect(line).not.toContain("secret stdout");
  expect(line.length).toBeLessThan(200);
});

test("logLine keeps exit code and stderr", () => {
  const parsed = JSON.parse(
    logLine("edit-check", {}, { exitCode: 2, stderr: "bad" }, now) as string
  );
  expect(parsed).toMatchObject({ exitCode: 2, stderr: "bad" });
});

test("hookLogPath lives under the guards cache", () => {
  expect(hookLogPath("/u")).toBe("/u/.cache/guards/hooks.log");
});

test("a crashing hook exits 0 and logs the crash", () => {
  const userHome = mkdtempSync(join(tmpdir(), "crash-"));
  const event = {
    hook_event_name: "Stop",
    transcript_path: join(userHome, "missing.jsonl"),
  };
  const result = Bun.spawnSync(
    ["bun", join(import.meta.dir, "run.ts"), "browser-check"],
    {
      stdin: Buffer.from(JSON.stringify(event)),
      env: { ...process.env, HOME: userHome, GUARDS_BROWSER_CHECK: "1" },
    }
  );
  expect(result.exitCode).toBe(0);
  const logged = JSON.parse(readFileSync(hookLogPath(userHome), "utf8").trim());
  expect(logged).toMatchObject({ hook: "browser-check", event: "Stop" });
  expect(logged.crashed).toContain("missing.jsonl");
});

test("logLine records the session and the lines bash-trim hid", () => {
  const event = { tool_name: "Bash", session_id: "session-1" };
  const parsed = JSON.parse(
    logLine("bash-trim", event, { hiddenLines: 42 }, now) as string
  );
  expect(parsed).toMatchObject({ session: "session-1", hiddenLines: 42 });
});

test("bash-trim saves the full output where its marker says", () => {
  const temporaryFolder = mkdtempSync(join(tmpdir(), "spill-"));
  const fullOutput = Array.from(
    { length: 400 },
    (_unused, i) => `line ${i}`
  ).join("\n");
  const event = {
    hook_event_name: "PostToolUse",
    tool_name: "Bash",
    session_id: "session-1",
    tool_use_id: "toolu_1",
    tool_response: { stdout: fullOutput, stderr: "" },
  };
  const result = Bun.spawnSync(
    ["bun", join(import.meta.dir, "run.ts"), "bash-trim"],
    {
      stdin: Buffer.from(JSON.stringify(event)),
      env: { ...process.env, HOME: temporaryFolder, TMPDIR: temporaryFolder },
    }
  );
  const trimmedOutput: string = JSON.parse(result.stdout.toString())
    .hookSpecificOutput.updatedToolOutput.stdout;
  const savedPath = /full output in (\S+):/.exec(trimmedOutput)?.[1] ?? "";
  expect(readFileSync(savedPath, "utf8")).toBe(fullOutput);
});

test("bash-trim deletes saved outputs older than seven days", () => {
  const temporaryFolder = mkdtempSync(join(tmpdir(), "spill-"));
  const oldOutputPath = join(temporaryFolder, "guards-output", "old.txt");
  mkdirSync(dirname(oldOutputPath), { recursive: true });
  writeFileSync(oldOutputPath, "old");
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  utimesSync(oldOutputPath, eightDaysAgo, eightDaysAgo);
  const fullOutput = Array.from(
    { length: 400 },
    (_unused, i) => `line ${i}`
  ).join("\n");
  const event = {
    hook_event_name: "PostToolUse",
    tool_name: "Bash",
    session_id: "session-1",
    tool_use_id: "toolu_2",
    tool_response: { stdout: fullOutput, stderr: "" },
  };
  Bun.spawnSync(["bun", join(import.meta.dir, "run.ts"), "bash-trim"], {
    stdin: Buffer.from(JSON.stringify(event)),
    env: { ...process.env, HOME: temporaryFolder, TMPDIR: temporaryFolder },
  });
  expect(existsSync(oldOutputPath)).toBe(false);
});

const context = (text: string) => ({
  output: {
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: text,
    },
  },
});

test("combineResults lets the first blocking result win alone", () => {
  const blocked = deny("no");
  expect(combineResults([context("a"), blocked, deny("later")])).toBe(blocked);
});

test("combineResults treats a non-zero exit code as blocking", () => {
  const stopped = { exitCode: 2, stderr: "stop" };
  expect(combineResults([null, stopped])).toBe(stopped);
});

test("combineResults joins every additional context into one output", () => {
  const combined = combineResults([context("a"), null, context("b")]) as {
    output: { hookSpecificOutput: { additionalContext: string } };
  };
  expect(combined.output.hookSpecificOutput.additionalContext).toBe("a\n\nb");
});

test("combineResults is null when no hook produced a result", () => {
  expect(combineResults([null, null])).toBeNull();
});

const runHooks = (names: string, event: object, userHome: string) =>
  Bun.spawnSync(["bun", join(import.meta.dir, "run.ts"), names], {
    stdin: Buffer.from(JSON.stringify(event)),
    env: { ...process.env, HOME: userHome, GUARDS_BROWSER_CHECK: "1" },
  });

test("a list of hooks runs in one process and logs each hook", () => {
  const userHome = mkdtempSync(join(tmpdir(), "list-"));
  const transcriptPath = join(userHome, "transcript.jsonl");
  writeFileSync(transcriptPath, "");
  const result = runHooks(
    "self-check,unchecked-guard",
    { hook_event_name: "Stop", transcript_path: transcriptPath },
    userHome
  );
  expect(result.exitCode).toBe(0);
  const logLines = existsSync(hookLogPath(userHome))
    ? readFileSync(hookLogPath(userHome), "utf8").trim().split("\n")
    : [];
  expect(logLines.every((line) => line === "" || JSON.parse(line).hook)).toBe(
    true
  );
});

test("a crash in one listed hook does not stop the next", () => {
  const userHome = mkdtempSync(join(tmpdir(), "list-crash-"));
  const result = runHooks(
    "browser-check,bash-guard",
    {
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: "echo ok" },
      transcript_path: join(userHome, "missing.jsonl"),
    },
    userHome
  );
  expect(result.exitCode).toBe(0);
  const logged = readFileSync(hookLogPath(userHome), "utf8");
  expect(logged).toContain('"hook":"browser-check"');
});

test("an unknown name in a list is refused", () => {
  const userHome = mkdtempSync(join(tmpdir(), "list-unknown-"));
  const result = runHooks("bash-guard,nope", {}, userHome);
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("unknown hook nope");
});
