import { afterEach, expect, test } from "bun:test";
import { decide } from "./delegation-rules.ts";

const sessionStart = { hook_event_name: "SessionStart" };

const contextOf = (result: ReturnType<typeof decide>) =>
  (result?.output as { hookSpecificOutput: { additionalContext: string } })
    .hookSpecificOutput.additionalContext;

afterEach(() => {
  delete process.env.GUARDS_DELEGATE_GUARD;
  delete process.env.GUARDS_DELEGATE_POLICY;
  delete process.env.ANTHROPIC_BASE_URL;
});

test("adds the delegation rules as session context", () => {
  const result = decide(sessionStart);
  expect(result?.output).toMatchObject({
    hookSpecificOutput: { hookEventName: "SessionStart" },
  });
  expect(contextOf(result)).toContain("harness:context-scout");
  expect(contextOf(result)).toContain("harness:worker");
  expect(contextOf(result)).toContain("small single-file tweak (<=1,000");
  expect(contextOf(result)).toContain("Resume the same worker");
  expect(contextOf(result)).toContain("bin/compact-run <command>");
});

test("uses advisory wording when GUARDS_DELEGATE_POLICY is selective", () => {
  process.env.GUARDS_DELEGATE_POLICY = "selective";
  expect(contextOf(decide(sessionStart))).toContain(
    "Handle a bounded task directly"
  );
});

test("states the rules the reply and commit message guards enforce, so a first attempt passes them", () => {
  const context = contextOf(decide(sessionStart));
  expect(context).toContain("Check what your reply names before you send it");
  expect(context).toContain("one lower-case conventional commit subject line");
});

test.each([
  ["GUARDS_UNCHECKED_GUARD", "Not checked:"],
  ["GUARDS_COMMIT_MESSAGE_GUARD", "commit message"],
])("leaves out the rule of a guard turned off with %s=0", (variable, rule) => {
  process.env[variable] = "0";
  try {
    expect(contextOf(decide(sessionStart))).not.toContain(rule);
  } finally {
    delete process.env[variable];
  }
});

test("adds nothing when GUARDS_DELEGATE_GUARD is 0", () => {
  process.env.GUARDS_DELEGATE_GUARD = "0";
  expect(decide(sessionStart)).toBeNull();
});

test("adds nothing when launched by claude-lite", () => {
  process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:11434";
  expect(decide(sessionStart)).toBeNull();
});

const withDelegationModel = (value: string | undefined, run: () => void) => {
  const previous = process.env.GUARDS_DELEGATE_MODEL;
  if (value === undefined) delete process.env.GUARDS_DELEGATE_MODEL;
  else process.env.GUARDS_DELEGATE_MODEL = value;
  try {
    run();
  } finally {
    if (previous === undefined) delete process.env.GUARDS_DELEGATE_MODEL;
    else process.env.GUARDS_DELEGATE_MODEL = previous;
  }
};

test("names the GUARDS_DELEGATE_MODEL model on every Agent call", () => {
  withDelegationModel("sonnet", () => {
    const context = contextOf(decide(sessionStart));
    expect(context).toContain(
      '- Every Agent call names model: `"sonnet"`, including `harness:context-scout` and `harness:worker`.'
    );
    expect(context).not.toContain("haiku");
    expect(context).not.toContain("Haiku delegation");
  });
});

test.each([undefined, ""])(
  "leaves each agent on its own model when GUARDS_DELEGATE_MODEL is %s",
  (value) => {
    withDelegationModel(value, () => {
      const context = contextOf(decide(sessionStart));
      expect(context).toContain(
        "- Name no model on an Agent call: each agent runs on the model its definition sets."
      );
      expect(context).not.toContain('`"haiku"` by default');
    });
  }
);
