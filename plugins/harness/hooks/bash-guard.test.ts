import { afterEach, expect, test } from "bun:test";
import { decide } from "./bash-guard.ts";

const decisionFor = (command: string, toolName = "Bash") =>
  (decide({ tool_name: toolName, tool_input: { command } }) as any)?.output
    .hookSpecificOutput;

const denied = (command: string) =>
  decisionFor(command)?.permissionDecision === "deny";

const deniedUnderBridge = (command: string) => {
  process.env.CLAUDE_KIT_HOOK_BRIDGE = "1";
  return denied(command);
};

afterEach(() => {
  delete process.env.CLAUDE_KIT_HOOK_BRIDGE;
});

const UNBOUNDED_COMMANDS = [
  "git log",
  "git -C /x log --stat",
  "git diff",
  "git diff HEAD~3",
  "find . -name '*.ts'",
  "PAGER=cat git log",
  "env git log",
  "command git diff",
  "GIT_PAGER=cat LESS=-R git diff HEAD~1",
  "cd /repo && git log",
  "git status; git diff HEAD~1",
  "find . | xargs rm",
  "find . -name x || tail -5 log",
  "find . -name x 2>/dev/null",
  "git log && echo done",
  "git log &",
  "git diff > change.patch",
  "git log # everything",
  "find . -name '*.orig' -print -delete",
  "find . -name '*.ts' -exec wc -l {} +",
  "git log\ngit status",
];

test.each(UNBOUNDED_COMMANDS)(
  "Claude Code runs %s unchanged, since bash-trim bounds its output afterwards",
  (command) =>
    expect(decide({ tool_name: "Bash", tool_input: { command } })).toBeNull()
);

test.each(UNBOUNDED_COMMANDS)(
  "under a hook bridge %s is denied, since nothing trims its output there",
  (command) => expect(deniedUnderBridge(command)).toBe(true)
);

test.each([
  "cat package-lock.json",
  "ls && cat go.sum",
  "git log && cat package-lock.json",
])("denies %s in Claude Code and under a hook bridge", (command) => {
  expect(denied(command)).toBe(true);
  expect(deniedUnderBridge(command)).toBe(true);
});

test.each([
  "git log --oneline -n 20",
  "git log -5",
  "git log | head -20",
  "git diff --stat",
  "git diff --name-status main",
  "git diff --numstat",
  "git diff --quiet || echo changed",
  "git diff | head -50",
  "find . -maxdepth 2 -name x",
  "find . -name x | wc -l",
  "cat package-lock.json | grep left-pad",
  "echo 'git log'",
  "git status",
  "cat src/a.ts",
  "PAGER=cat git log -n 5",
  "env git status",
  "echo PAGER=cat git log",
  "find . -name '*.ts' | xargs wc -l | sort -n | tail -25",
  "git log --stat | grep -v x | head -20",
])("allows %s under a hook bridge too", (command) =>
  expect(deniedUnderBridge(command)).toBe(false)
);

test("denial messages never point at the denied Glob or Grep tools", () => {
  const result = decide({ tool_input: { command: "find . -name '*.ts'" } });
  expect(JSON.stringify(result)).not.toMatch(/Glob|Grep/);
});

test("Qwen Code's shell tool is denied, since only Claude Code's Bash output is trimmed", () =>
  expect(decisionFor("git log", "run_shell_command").permissionDecision).toBe(
    "deny"
  ));
