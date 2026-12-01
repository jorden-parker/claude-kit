import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  decideUncheckedFromReply as decideFromReply,
  decideUncheckedFromTranscript as decideFromTranscript,
} from "./unchecked-guard.ts";

const assistantText = (...texts: string[]) =>
  JSON.stringify({
    type: "assistant",
    message: {
      role: "assistant",
      content: texts.map((text) => ({ type: "text", text })),
    },
  });
const userText = JSON.stringify({
  type: "user",
  message: { role: "user", content: "plan it" },
});
const stop = { hook_event_name: "Stop" };
const blocks = (lines: string[]) =>
  decideFromReply(stop, lines.join("\n"))?.exitCode === 2;

afterEach(() => {
  delete process.env.GUARDS_UNCHECKED_GUARD;
});

test("blocks a reply with a Not checked line", () =>
  expect(
    blocks([
      assistantText("Split the plugin.\n\nNot checked: the sync scripts."),
    ])
  ).toBe(true));

test("blocks a Not checked line inside a list or bold text", () =>
  expect(blocks([assistantText("- **Not verified:** the other hosts.")])).toBe(
    true
  ));

test("blocks a first-person admission", () =>
  expect(blocks([assistantText("I didn't check the tests.")])).toBe(true));

test("passes a reply that reports what it checked", () =>
  expect(blocks([assistantText("Checked: the sync scripts pass.")])).toBe(
    false
  ));

test("passes when nothing was left unchecked", () =>
  expect(blocks([assistantText("Not checked: nothing.")])).toBe(false));

test("passes prose where not checked is not a label", () =>
  expect(blocks([assistantText("The box is not checked by default.")])).toBe(
    false
  ));

test("passes when stop_hook_active is true", () =>
  expect(
    decideFromReply(
      { ...stop, stop_hook_active: true },
      assistantText("Not checked: the sync scripts.")
    )
  ).toBeNull());

test("passes when GUARDS_UNCHECKED_GUARD is 0", () => {
  process.env.GUARDS_UNCHECKED_GUARD = "0";
  expect(blocks([assistantText("Not checked: the sync scripts.")])).toBe(false);
});

test("an earlier unchecked reply does not block a plain last reply", () =>
  expect(
    blocks([
      assistantText("Not checked: the sync scripts."),
      userText,
      assistantText("Checked: the sync scripts pass."),
    ])
  ).toBe(false));

test("tells Claude to check before it plans", () =>
  expect(
    decideFromReply(stop, assistantText("Not checked: the sync scripts."))
      ?.stderr
  ).toContain("Check them now"));

test("decideFromTranscript reads the last reply from a transcript file", () => {
  const transcriptPath = join(
    mkdtempSync(join(tmpdir(), "ug-")),
    "session.jsonl"
  );
  writeFileSync(transcriptPath, assistantText("Not checked: the tests."));
  expect(
    decideFromTranscript({ ...stop, transcript_path: transcriptPath })?.exitCode
  ).toBe(2);
});
