import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  computeTranscriptUsd,
  decideCostGuardFailure,
  decideCostGuardPost,
  decideCostGuardPre,
  recordAuthoritativeCost,
} from "./cost-guard.ts";

let sandboxDirectory = "";
const savedEnv: Record<string, string | undefined> = {};

const WATCHED_ENV = [
  "CLAUDE_KIT_COST_GUARD",
  "CLAUDE_KIT_COST_GUARD_DIR",
  "CLAUDE_KIT_SESSION_WARN_USD",
  "CLAUDE_KIT_SESSION_HARD_CAP_USD",
  "CLAUDE_KIT_DAILY_WARN_USD",
  "CLAUDE_KIT_DAILY_HARD_CAP_USD",
  "CLAUDE_KIT_MAX_TOOL_ERRORS",
  "CC_GOV_BYPASS",
  "CC_GOV_SESSION_WARN_USD",
  "CC_GOV_SESSION_HARD_CAP_USD",
];

beforeEach(() => {
  sandboxDirectory = mkdtempSync(join(tmpdir(), "cost-guard-"));
  for (const key of WATCHED_ENV) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  process.env.CLAUDE_KIT_COST_GUARD_DIR = sandboxDirectory;
});

afterEach(() => {
  for (const key of WATCHED_ENV) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(sandboxDirectory, { recursive: true, force: true });
});

function writeTranscript(entries: unknown[]): string {
  const path = join(sandboxDirectory, "transcript.jsonl");
  writeFileSync(
    path,
    entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n"
  );
  return path;
}

test("computeTranscriptUsd keeps the final streaming chunk and prices 1h cache writes at 2x", () => {
  const path = writeTranscript([
    {
      message: {
        id: "msg-1",
        model: "claude-opus-4-6",
        usage: { input_tokens: 1_000, output_tokens: 1 },
      },
    },
    {
      message: {
        id: "msg-1",
        model: "claude-opus-4-6",
        usage: {
          input_tokens: 100_000,
          output_tokens: 10_000,
          cache_creation: {
            ephemeral_5m_input_tokens: 0,
            ephemeral_1h_input_tokens: 100_000,
          },
          cache_read_input_tokens: 0,
        },
      },
    },
  ]);
  const totalUsd = computeTranscriptUsd(path, {});
  expect(totalUsd).toBeCloseTo(1.75, 4);
});

test("session hard cap stops PostToolUse and subsequent PreToolUse with continue false", () => {
  const path = writeTranscript([
    {
      message: {
        id: "msg-cap",
        model: "claude-opus-4-6",
        usage: { input_tokens: 1_000, output_tokens: 10_000 },
      },
    },
  ]);

  process.env.CLAUDE_KIT_SESSION_HARD_CAP_USD = "0.20";
  process.env.CLAUDE_KIT_SESSION_WARN_USD = "0.10";

  const postResult = decideCostGuardPost({
    session_id: "session-over",
    tool_name: "Read",
    transcript_path: path,
  });
  expect(postResult?.output).toMatchObject({ continue: false });
  expect((postResult?.output as { stopReason: string }).stopReason).toContain(
    "SESSION CAP REACHED"
  );

  const preResult = decideCostGuardPre({
    session_id: "session-over",
    tool_name: "Edit",
  });
  expect(preResult?.output).toMatchObject({ continue: false });
  expect((preResult?.output as { stopReason: string }).stopReason).toContain(
    "SESSION CAP REACHED"
  );
});

test("budget notice emits once via additionalContext and then throttles", () => {
  const path = writeTranscript([
    {
      message: {
        id: "msg-warn",
        model: "claude-opus-4-6",
        usage: { input_tokens: 1_000, output_tokens: 10_000 },
      },
    },
  ]);
  process.env.CLAUDE_KIT_SESSION_HARD_CAP_USD = "2.00";
  process.env.CLAUDE_KIT_SESSION_WARN_USD = "0.20";

  const first = decideCostGuardPost({
    session_id: "session-warn",
    tool_name: "Read",
    transcript_path: path,
  });
  expect(
    (first?.output as { hookSpecificOutput: { additionalContext: string } })
      .hookSpecificOutput.additionalContext
  ).toContain("Budget notice");

  const second = decideCostGuardPost({
    session_id: "session-warn",
    tool_name: "Read",
    transcript_path: path,
  });
  expect(second).toBeNull();
});

test("authoritative cost from statusLine overrides transcript estimation", () => {
  const path = writeTranscript([
    {
      message: {
        id: "msg-huge",
        model: "claude-opus-4-6",
        usage: { input_tokens: 0, output_tokens: 300_000 },
      },
    },
  ]);
  process.env.CLAUDE_KIT_SESSION_HARD_CAP_USD = "6.00";
  process.env.CLAUDE_KIT_SESSION_WARN_USD = "2.50";

  recordAuthoritativeCost("session-auth", 1.99, sandboxDirectory);
  expect(
    decideCostGuardPost({
      session_id: "session-auth",
      tool_name: "Read",
      transcript_path: path,
    })
  ).toBeNull();

  recordAuthoritativeCost("session-auth", 6.05, sandboxDirectory);
  const stopped = decideCostGuardPost({
    session_id: "session-auth",
    tool_name: "Read",
    transcript_path: path,
  });
  expect(stopped?.output).toMatchObject({ continue: false });
  expect((stopped?.output as { stopReason: string }).stopReason).toContain(
    "$6.05"
  );
});

test("PostToolUseFailure trips circuit breaker at 5 consecutive errors and PostToolUse resets it", () => {
  for (let i = 0; i < 4; i++) {
    expect(
      decideCostGuardFailure({ session_id: "session-loop", tool_name: "Bash" })
    ).toBeNull();
  }

  const tripped = decideCostGuardFailure({
    session_id: "session-loop",
    tool_name: "Bash",
  });
  expect(tripped?.output).toMatchObject({ continue: false });
  expect((tripped?.output as { stopReason: string }).stopReason).toContain(
    "CIRCUIT BREAKER"
  );

  expect(
    decideCostGuardPost({
      session_id: "session-loop",
      tool_name: "Bash",
      tool_response: { exitCode: 0, is_error: false },
    })
  ).toBeNull();

  expect(
    decideCostGuardFailure({ session_id: "session-loop", tool_name: "Bash" })
  ).toBeNull();
});
