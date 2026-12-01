import { afterEach, expect, test } from "bun:test";
import { decide } from "./commit-message-guard.ts";

const denialReason = (command: string): string | undefined =>
  (
    decide({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command },
    })?.output as {
      hookSpecificOutput?: { permissionDecisionReason?: string };
    }
  )?.hookSpecificOutput?.permissionDecisionReason;

const heredocCommit = (message: string) =>
  `git commit -m "$(cat <<'EOF'\n${message}\nEOF\n)"`;

afterEach(() => {
  delete process.env.GUARDS_COMMIT_MESSAGE_GUARD;
});

test("denies a subject with title-cased words and names them", () => {
  const reason = denialReason('git commit -m "Block a reply from Claude"');
  expect(reason).toContain("Block");
  expect(reason).toContain("Claude");
});

test("passes a lower-case conventional subject", () =>
  expect(
    denialReason(
      'git commit -m "fix: block a reply that names unchecked things"'
    )
  ).toBeUndefined());

test("passes identifiers and acronyms that are not title-cased", () =>
  expect(
    denialReason(
      'git commit -m "refactor: export decideFromReply and HookEvent, update README.md"'
    )
  ).toBeUndefined());

test("denies a single-quoted subject after other commands", () =>
  expect(denialReason("git add . && git commit -am 'Fix the bug'")).toContain(
    "Fix"
  ));

test("denies a description given as a second message", () =>
  expect(
    denialReason('git commit -m "feat: add the guard" -m "this explains why"')
  ).toContain("description"));

test("denies a description in a heredoc message", () =>
  expect(
    denialReason(heredocCommit("feat: add the guard\n\nthis explains why"))
  ).toContain("description"));

test("passes a heredoc subject followed by a trailer", () =>
  expect(
    denialReason(
      heredocCommit(
        "feat: add the guard\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"
      )
    )
  ).toBeUndefined());

test("passes a commit that gives no message", () =>
  expect(denialReason("git commit --amend --no-edit")).toBeUndefined());

test("passes a command that is not a commit", () =>
  expect(denialReason('echo "Hello World"')).toBeUndefined());

test("passes a commit command that is only quoted text", () =>
  expect(denialReason("echo \"git commit -m 'Fix the bug'\"")).toBeUndefined());

test("passes when GUARDS_COMMIT_MESSAGE_GUARD is 0", () => {
  process.env.GUARDS_COMMIT_MESSAGE_GUARD = "0";
  expect(denialReason('git commit -m "Block a reply"')).toBeUndefined();
});

test("denies a subject with no conventional type", () =>
  expect(denialReason('git commit -m "add the guard"')).toContain(
    "conventional"
  ));

test("denies a type that is not a conventional commit type", () =>
  expect(denialReason('git commit -m "feature: add the guard"')).toContain(
    "conventional"
  ));

test("denies a subject with no space after the colon", () =>
  expect(denialReason('git commit -m "fix:add the guard"')).toContain(
    "conventional"
  ));

test("passes a subject with a scope and a breaking change mark", () =>
  expect(
    denialReason('git commit -m "feat(guards)!: deny a subject with no type"')
  ).toBeUndefined());
