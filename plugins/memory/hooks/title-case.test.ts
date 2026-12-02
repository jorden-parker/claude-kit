import { expect, test } from "claude-code/testing";
import { caseTitle, mergeTitleTerms, parseTitleTerms } from "./title-case";

test("words are capitalized and small words inside the title are lowered", () => {
  expect(caseTitle("add the viewer")).toBe("Add the Viewer");
  expect(caseTitle("the end of the")).toBe("The End of The");
  expect(caseTitle("Move Notes Into The Store")).toBe(
    "Move Notes Into the Store"
  );
});

test("abbreviations and product names take their own casing", () => {
  expect(caseTitle("Ai meal suggestion disclosure")).toBe(
    "AI Meal Suggestion Disclosure"
  );
  expect(caseTitle("github sync for the api")).toBe("GitHub Sync for the API");
  expect(caseTitle("ios and macos builds")).toBe("iOS and macOS Builds");
  expect(caseTitle("update the readme and claude.md")).toBe(
    "Update the README and CLAUDE.md"
  );
  expect(caseTitle("npm install fails in ci")).toBe("npm Install Fails in CI");
});

test("a word keeps its punctuation and its possessive", () => {
  expect(caseTitle("local setup: flint, opencode plugin")).toBe(
    "Local Setup: Flint, OpenCode Plugin"
  );
  expect(caseTitle("github's api (json) limits")).toBe(
    "GitHub's API (JSON) Limits"
  );
});

test("the word after a colon is capitalized", () => {
  expect(caseTitle("plan: a new start")).toBe("Plan: A New Start");
  expect(caseTitle("step 03: add a failing test")).toBe(
    "Step 03: Add a Failing Test"
  );
});

test("code and file names are left as they are", () => {
  expect(caseTitle("add `cl logs` to the readme")).toBe(
    "Add `cl logs` to the README"
  );
  expect(caseTitle("point the workflow at notes-viewer/go.mod")).toBe(
    "Point the Workflow at notes-viewer/go.mod"
  );
  expect(caseTitle("add failing tests for pruneSavedOutputs")).toBe(
    "Add Failing Tests for pruneSavedOutputs"
  );
  expect(caseTitle("the /handoff command and --list flag")).toBe(
    "The /handoff Command and --list Flag"
  );
  expect(caseTitle("bump guards to 0.8.0 in package.json")).toBe(
    "Bump Guards to 0.8.0 in package.json"
  );
  expect(caseTitle("read OLLAMA_HOST and total_tokens")).toBe(
    "Read OLLAMA_HOST and total_tokens"
  );
});

test("a lowercase hyphenated name is left as it is", () => {
  expect(caseTitle("claude-kit notes viewer")).toBe("claude-kit Notes Viewer");
  expect(caseTitle("sign-in/sign-up flow")).toBe("sign-in/sign-up Flow");
});

test("words joined by a slash are each cased", () => {
  expect(caseTitle("thumbs up/down")).toBe("Thumbs Up/Down");
  expect(caseTitle("api/cli parity")).toBe("API/CLI Parity");
});

test("only the case of letters changes", () => {
  const title = "  the  ui:\tßeta `a b`  and  ǆ's e.g. “quoted” end…";
  expect(caseTitle(title).toLowerCase()).toBe(title.toLowerCase());
  expect(caseTitle("")).toBe("");
});

test("terms from the file are read one per line and override the built-in ones", () => {
  const userTerms = parseTitleTerms(
    "# my commands\ncl\n\n  Flint  \ntwo words\r\nGithub\n"
  );
  expect(userTerms).toEqual(["cl", "Flint", "Github"]);
  const terms = mergeTitleTerms(userTerms);
  expect(caseTitle("add cl stats to github", terms)).toBe(
    "Add cl Stats to Github"
  );
  expect(caseTitle("the api", terms)).toBe("The API");
});
