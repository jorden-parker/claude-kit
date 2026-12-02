import { test, expect } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { formatHookBlocks } from "./hook-blocks.ts";

test("hook blocks count denials and harness Stop blocks from the hook log and other Stop blocks from transcripts, per hook, for the given sessions only", () => {
  const home = mkdtempSync(join(tmpdir(), "hook-blocks-"));
  try {
    mkdirSync(join(home, ".cache/guards"), { recursive: true });
    const log = [
      { hook: "bash-guard", session: "one", decision: "deny" },
      { hook: "bash-guard", session: "one", decision: "deny" },
      { hook: "read-guard", session: "one", decision: "allow" },
      { hook: "bash-guard", session: "other", decision: "deny" },
      { hook: "unchecked-guard", session: "one", event: "Stop", exitCode: 2 },
      { hook: "self-check", session: "other", event: "Stop", exitCode: 2 },
    ];
    writeFileSync(
      join(home, ".cache/guards/hooks.log"),
      log.map((row) => JSON.stringify(row)).join("\n") + "\nnot json\n"
    );
    const root = join(home, ".claude/projects/project");
    mkdirSync(join(root, "one/subagents"), { recursive: true });
    const summary = (sessionId: string, errors: string[]) =>
      JSON.stringify({
        type: "system",
        subtype: "stop_hook_summary",
        sessionId,
        hookErrors: errors,
      });
    writeFileSync(
      join(root, "one.jsonl"),
      [
        summary("one", ['["$HOME"/.claude/hooks/naming-review-gate.sh]: fix']),
        summary("one", ['["$HOME"/.claude/hooks/naming-review-gate.sh]: fix']),
        summary("one", []),
      ].join("\n")
    );
    writeFileSync(
      join(root, "one/subagents/agent.jsonl"),
      summary("one", [
        '[bun "$HOME/hooks/run.ts" browser-check,self-check,unchecked-guard]: fix',
        '["$HOME"/.claude/hooks/lint-fallow-gate.sh]: fix',
      ])
    );
    writeFileSync(
      join(root, "other.jsonl"),
      summary("other", ['["$HOME"/.claude/hooks/tdd-green-gate.sh]: fix'])
    );
    const text = formatHookBlocks(home, ["one"]);
    expect(text).toContain("Hook denials: 2");
    expect(text).toContain("bash-guard 2");
    expect(text).not.toContain("read-guard");
    expect(text).toContain("Stop and SubagentStop blocks: 4");
    expect(text).toContain("naming-review-gate 2");
    expect(text).toContain("unchecked-guard 1");
    expect(text).toContain("lint-fallow-gate 1");
    expect(text).not.toContain("browser-check");
    expect(text).not.toContain("self-check");
    expect(text).not.toContain("tdd-green-gate");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("hook blocks say so when no source has any", () => {
  const home = mkdtempSync(join(tmpdir(), "hook-blocks-empty-"));
  try {
    expect(formatHookBlocks(home, ["one"])).toContain("Hook denials: 0");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
