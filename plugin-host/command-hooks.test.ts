import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  additionalContextsOf,
  blockingReasonOf,
  hookCommandsOf,
  runCommandHooks,
} from "./command-hooks";

const HOOKS_FILE = {
  hooks: {
    PreToolUse: [
      { matcher: "Bash", hooks: [{ type: "command", command: "bash-only" }] },
      { matcher: "Edit|Write", hooks: [{ type: "command", command: "edits-only" }] },
      { hooks: [{ type: "prompt", command: "not-a-command-hook" }] },
    ],
  },
};

test("hookCommandsOf keeps the command hooks whose matcher fits the tool", () => {
  const commands = hookCommandsOf(HOOKS_FILE, "PreToolUse", "Write").map(
    (hook) => hook.command
  );

  expect(commands).toEqual(["edits-only"]);
});

test("a hook gets the input on stdin and the plugin root, and exit 2 blocks with its stderr", async () => {
  const [outcome] = await runCommandHooks(
    [
      {
        type: "command",
        command: 'echo "$(cat) ${CLAUDE_PLUGIN_ROOT} $CLAUDE_PROJECT_DIR" >&2; exit 2',
      },
    ],
    "/plugin/root",
    process.cwd(),
    { tool_name: "Bash" }
  );

  expect(blockingReasonOf(outcome!)).toBe(
    `{"tool_name":"Bash"} /plugin/root ${process.cwd()}`
  );
});

test("a deny decision on stdout blocks, and additionalContext is read from the same shape", async () => {
  const [denied, advised] = await runCommandHooks(
    [
      {
        type: "command",
        command: `echo '{"hookSpecificOutput":{"permissionDecision":"deny","permissionDecisionReason":"Not allowed"}}'`,
      },
      {
        type: "command",
        command: `echo '{"hookSpecificOutput":{"additionalContext":"Write a test first"}}'`,
      },
    ],
    "/plugin/root",
    process.cwd(),
    {}
  );

  expect(blockingReasonOf(denied!)).toBe("Not allowed");
  expect(blockingReasonOf(advised!)).toBeUndefined();
  expect(additionalContextsOf(advised!, false)).toEqual(["Write a test first"]);
});

test("real guards trim output replaces the host result and retains its full log", async () => {
  const { replacementTextOf } = await import("./command-hooks");
  const pluginRoot = `${import.meta.dir}/../plugins/harness`;
  const original = Array.from({ length: 500 }, (_, index) => `line ${index} ${index === 250 ? "MIDDLE_SENTINEL" : "payload"}`).join("\n");
  const previousHome = process.env.HOME;
  process.env.HOME = await mkdtemp(join(tmpdir(), "command-hooks-home-"));
  const [outcome] = await runCommandHooks([{ type: "command", command: 'bun "${CLAUDE_PLUGIN_ROOT}/hooks/run.ts" bash-trim' }], pluginRoot, process.cwd(), {
    tool_name: "Bash", session_id: `test-${crypto.randomUUID()}`, tool_use_id: "trim", tool_response: { stdout: original, stderr: "" },
  }).finally(() => {
    process.env.HOME = previousHome;
  });
  const text = replacementTextOf(outcome!);
  expect(text).toBeDefined();
  expect(text).not.toContain("MIDDLE_SENTINEL");
  expect(text).toContain("full output in");
});
