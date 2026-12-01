import { expect, test } from "bun:test";
import { decide } from "./reviewer-guard.ts";

const isDenied = (command: string, agentType = "harness:reviewer") =>
  (
    decide({
      tool_name: "Bash",
      tool_input: { command },
      agent_type: agentType,
    }) as any
  )?.output?.hookSpecificOutput?.permissionDecision === "deny";

test.each([
  "rm -rf src",
  "git commit -m fix",
  "git push",
  "git checkout main",
  "git reset --hard",
  "git stash",
  "sed -i 's/a/b/' file.ts",
  "echo hi > file.ts",
  "cat a >> b",
  "mv a b",
  "cp a b",
  "touch new.ts",
  "mkdir out",
  "tee out.txt",
  "npm install left-pad",
  "pnpm add zod",
  "bun add zod",
  "pip install requests",
  "chmod +x run.sh",
  "cd /tmp/worktree && git add .",
  "ls | xargs rm",
])("a reviewer cannot run %s", (command) => {
  expect(isDenied(command)).toBe(true);
});

test.each([
  "git diff",
  "git show --stat HEAD",
  "git log -n 5 --oneline",
  "git grep -n decide",
  "git status --short",
  "ls -la",
  "wc -l src/a.ts",
  "grep -rn foo src",
  "sed -n 1,40p a.ts",
  "cd /tmp/worktree && bun test",
  "bun test 2>&1 | tail -n 20",
  "git diff > /dev/null",
])("a reviewer can run %s", (command) => {
  expect(isDenied(command)).toBe(false);
});

test("small-plan-reviewer is also read-only", () => {
  expect(isDenied("git commit -m x", "planner:small-plan-reviewer")).toBe(true);
});

test("other agents and the main session are not limited", () => {
  expect(isDenied("rm -rf build", "harness:worker")).toBe(false);
  expect(isDenied("rm -rf build", "")).toBe(false);
});

test("non-shell tools pass through", () => {
  expect(
    decide({
      tool_name: "Read",
      tool_input: { file_path: "a" },
      agent_type: "harness:reviewer",
    })
  ).toBeNull();
});
