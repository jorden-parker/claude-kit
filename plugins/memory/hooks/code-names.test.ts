import { expect, test } from "claude-code/testing";
import {
  isKebabName,
  listBareKebabWords,
  listCodeNames,
  titleCaseCompound,
  toNamePattern,
  unwrapNames,
  wrapNames,
} from "./code-names";

const names = listCodeNames(
  ["bash-trim", "End-to-End", "cl", "API"],
  [
    "claude-kit",
    "claude-kit-private",
    "research",
    "tmp.Ab12",
    "plan-2026-11-16",
  ]
);
const wrap = (line: string) => wrapNames(line, toNamePattern(names));

test("only lowercase hyphenated names without a number piece are code names", () => {
  expect(names).toEqual(["claude-kit-private", "claude-kit", "bash-trim"]);
  expect(isKebabName("v2-migration")).toBe(true);
  expect(isKebabName("plan-2026-11-16")).toBe(false);
  expect(isKebabName("Claude-Kit")).toBe(false);
});

test("a bare name gets backticks wherever it stands as a word", () => {
  expect(wrap("Fix claude-kit and bash-trim.")).toBe(
    "Fix `claude-kit` and `bash-trim`."
  );
  expect(
    wrap("claude-kit's doctor, (claude-kit) and **claude-kit**: done")
  ).toBe("`claude-kit`'s doctor, (`claude-kit`) and **`claude-kit`**: done");
  expect(wrap("move it into claude-kit-private")).toBe(
    "move it into `claude-kit-private`"
  );
});

test("a name already in backticks, or part of longer code, is left as it is", () => {
  const untouched = [
    "Fix `claude-kit` and `cd claude-kit && ls`.",
    "See /Users/me/src/claude-kit/README.md and src/claude-kit.",
    "Open https://github.com/me/claude-kit and claude-kit.dev.",
    "Read [the repo](../claude-kit) and [claude-kit](https://example.com).",
    "Run --claude-kit, claude-kit.json, claude-kit_v2, @me/claude-kit and claude-kit@1.",
    "Use claude-kits, my-claude-kit, claude-kit-next and claude-kit:doctor.",
    "An open `span with claude-kit",
    "<claude-kit> and name=claude-kit",
  ];
  for (const line of untouched) expect(wrap(line)).toBe(line);
});

test("with no names nothing is wrapped", () => {
  expect(wrapNames("Fix claude-kit.", toNamePattern([]))).toBe(
    "Fix claude-kit."
  );
});

test("wrapping a line twice changes nothing more", () => {
  const wrapped = wrap("claude-kit and claude-kit-private, then `claude-kit`");
  expect(wrapped).toBe(
    "`claude-kit` and `claude-kit-private`, then `claude-kit`"
  );
  expect(wrap(wrapped)).toBe(wrapped);
});

test("unwrapping takes the backticks off known names only", () => {
  expect(
    unwrapNames("`claude-kit` and `other-name` and `claude-kit x`", names)
  ).toBe("claude-kit and `other-name` and `claude-kit x`");
});

test("bare hyphenated words are listed outside code, links and paths", () => {
  expect(
    listBareKebabWords(
      "Use bash-trim, `edit-check`, src/read-guard.ts, [x](a-b) and plan-2026-11-16 or ci-status."
    )
  ).toEqual(["bash-trim", "ci-status"]);
});

test("a hyphenated word is title-cased part by part", () => {
  expect(titleCaseCompound("bash-trim")).toBe("Bash-Trim");
  expect(titleCaseCompound("end-to-end")).toBe("End-to-End");
});
