import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  decideReadDedupPost,
  decideReadDedupPre,
  decideReadDedupPreCompact,
} from "./read-dedup.ts";

let sandboxDirectory = "";
const savedEnv: Record<string, string | undefined> = {};

const WATCHED_ENV = [
  "CLAUDE_KIT_READ_DEDUP",
  "CLAUDE_KIT_READ_DEDUP_DIR",
  "CLAUDE_KIT_READ_DEDUP_WINDOW",
];

beforeEach(() => {
  sandboxDirectory = mkdtempSync(join(tmpdir(), "read-dedup-"));
  for (const key of WATCHED_ENV) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  process.env.CLAUDE_KIT_READ_DEDUP_DIR = join(sandboxDirectory, "state");
});

afterEach(() => {
  for (const key of WATCHED_ENV) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(sandboxDirectory, { recursive: true, force: true });
});

function writeSampleTs(): string {
  const path = join(sandboxDirectory, "sample.ts");
  writeFileSync(
    path,
    [
      "export interface Account {",
      "  id: string;",
      "}",
      "export function loadAccount(id: string): Account {",
      "  return { id };",
      "}",
    ].join("\n") + "\n"
  );
  return path;
}

test("soft-blocks duplicate unchanged Read once with outline and allows retry", () => {
  const samplePath = writeSampleTs();

  decideReadDedupPost({
    session_id: "session-rd",
    tool_name: "Read",
    tool_input: { file_path: samplePath },
  });

  const denied = decideReadDedupPre({
    session_id: "session-rd",
    tool_name: "Read",
    tool_input: { file_path: samplePath },
  });
  const reason = (
    denied?.output as {
      hookSpecificOutput: {
        permissionDecision: string;
        permissionDecisionReason: string;
      };
    }
  ).hookSpecificOutput;
  expect(reason.permissionDecision).toBe("deny");
  expect(reason.permissionDecisionReason).toContain("Outline:");
  expect(reason.permissionDecisionReason).toContain(
    "export function loadAccount"
  );

  const retry = decideReadDedupPre({
    session_id: "session-rd",
    tool_name: "Read",
    tool_input: { file_path: samplePath },
  });
  expect(retry).toBeNull();
});

test("clears cached reads on Edit and PreCompact, and allows reads past 2000 lines", () => {
  const samplePath = writeSampleTs();

  decideReadDedupPost({
    session_id: "session-rd-reset",
    tool_name: "Read",
    tool_input: { file_path: samplePath },
  });

  expect(
    decideReadDedupPre({
      session_id: "session-rd-reset",
      tool_name: "Read",
      tool_input: { file_path: samplePath, offset: 2001, limit: 200 },
    })
  ).toBeNull();

  decideReadDedupPost({
    session_id: "session-rd-reset",
    tool_name: "Edit",
    tool_input: { file_path: samplePath },
  });
  expect(
    decideReadDedupPre({
      session_id: "session-rd-reset",
      tool_name: "Read",
      tool_input: { file_path: samplePath },
    })
  ).toBeNull();

  decideReadDedupPost({
    session_id: "session-rd-reset",
    tool_name: "Read",
    tool_input: { file_path: samplePath },
  });
  decideReadDedupPreCompact({ session_id: "session-rd-reset" });
  expect(
    decideReadDedupPre({
      session_id: "session-rd-reset",
      tool_name: "Read",
      tool_input: { file_path: samplePath },
    })
  ).toBeNull();
});

test("chained read-guard and read-dedup-pre forward updatedInput limit 300", () => {
  const longPath = join(sandboxDirectory, "long.ts");
  const lines = Array.from({ length: 450 }, (_unused, i) =>
    i === 0 ? "export function alpha() { return 1; }" : `const v${i} = ${i};`
  );
  writeFileSync(longPath, lines.join("\n") + "\n");

  const runScript = join(import.meta.dir, "run.ts");
  const env = {
    ...process.env,
    HOME: sandboxDirectory,
    CLAUDE_KIT_READ_DEDUP_DIR: join(sandboxDirectory, "state"),
  };

  const firstPre = Bun.spawnSync(
    ["bun", runScript, "read-guard,read-dedup-pre"],
    {
      stdin: Buffer.from(
        JSON.stringify({
          hook_event_name: "PreToolUse",
          session_id: "session-chain",
          tool_name: "Read",
          tool_input: { file_path: longPath },
        })
      ),
      env,
    }
  );
  expect(firstPre.exitCode).toBe(0);
  const rewritten = JSON.parse(firstPre.stdout.toString()).hookSpecificOutput
    .updatedInput;
  expect(rewritten.limit).toBe(300);

  Bun.spawnSync(["bun", runScript, "read-dedup-post"], {
    stdin: Buffer.from(
      JSON.stringify({
        hook_event_name: "PostToolUse",
        session_id: "session-chain",
        tool_name: "Read",
        tool_input: rewritten,
      })
    ),
    env,
  });

  const secondPre = Bun.spawnSync(
    ["bun", runScript, "read-guard,read-dedup-pre"],
    {
      stdin: Buffer.from(
        JSON.stringify({
          hook_event_name: "PreToolUse",
          session_id: "session-chain",
          tool_name: "Read",
          tool_input: { file_path: longPath },
        })
      ),
      env,
    }
  );
  expect(secondPre.exitCode).toBe(0);
  const secondDecision = JSON.parse(
    secondPre.stdout.toString()
  ).hookSpecificOutput;
  expect(secondDecision.permissionDecision).toBe("deny");
  expect(secondDecision.permissionDecisionReason).toContain(
    "export function alpha"
  );
});
