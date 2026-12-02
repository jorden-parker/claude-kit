import type {
  On,
  PromptAutocompleteInput,
  PromptAutocompleteResult,
} from "claude-code";
import { expect, mock, test, type Engine } from "claude-code/testing";

const SKILL_TEXT =
  "---\nname: find-root-cause\nuser-invocable: false\n---\n\n# Find the root cause\nFinish before you answer.";

const autocompleteAt = (text: string) => {
  const start = text.search(/\S*$/);
  return { text, cursor: text.length, token: text.slice(start), start };
};

type AutocompleteCall = {
  autocomplete: (
    input: PromptAutocompleteInput
  ) => Promise<PromptAutocompleteResult>;
};

const autocomplete = ($: Engine, text: string) =>
  ($.prompt as unknown as AutocompleteCall).autocomplete(autocompleteAt(text));

const suggestedTexts = (reply: { suggestions: readonly { text: string }[] }) =>
  reply.suggestions.map((suggestion) => suggestion.text);

const buildRootCauseCommand = (args: string) => ({
  command: "root-cause",
  args,
  origin: { kind: "composer" as const },
  presentation: { isFullscreen: false, columns: 80 },
});

const recordSubmittedPrompts = (on: On) => {
  const clock = mock.clock(on, { now: 0 });
  const submittedPrompts: string[] = [];
  on("prompt.submit", (_, e) => {
    submittedPrompts.push(e.text);
    return { text: e.text };
  });
  return { clock, submittedPrompts };
};

test("session start registers the bare /root-cause command with a hint that lists fix and plan", async ($, on) => {
  const commands: { name: string; argumentHint?: string }[] = [];
  on("command.register", (_, e) => {
    commands.push({ name: e.name, argumentHint: e.argumentHint });
    return { value: { command: e.name } };
  });
  on("session.start", (_, e) => ({ cwd: e.cwd }));

  await $.session.start({
    cwd: "/repo",
    surface: "terminal",
    isInteractive: true,
  });

  expect(commands.map((command) => command.name)).toEqual(["root-cause"]);
  expect(commands[0]!.argumentHint).toContain("fix");
  expect(commands[0]!.argumentHint).toContain("plan");
});

test("/root-cause submits the skill's instructions with the request, image token included", async ($, on) => {
  const { clock, submittedPrompts } = recordSubmittedPrompts(on);
  const readPaths: string[] = [];
  on("fs.read", (_, e) => {
    readPaths.push(e.path);
    return { value: SKILL_TEXT };
  });

  const reply = await $.command.run(
    buildRootCauseCommand("  fix TypeError in app.ts [Image #1] ")
  );
  await clock.settle();

  expect(reply.text).toContain("root cause");
  expect(submittedPrompts).toHaveLength(1);
  expect(submittedPrompts[0]).toContain(
    "Request: fix TypeError in app.ts [Image #1]"
  );
  expect(submittedPrompts[0]).toContain(
    "# Find the root cause\nFinish before you answer."
  );
  expect(submittedPrompts[0]).not.toContain("user-invocable");
  expect(submittedPrompts[0]).toContain("do not call the Skill tool");
  expect(submittedPrompts[0]).toContain(
    "/skills/find-root-cause). SKILL.md is included"
  );
  expect(readPaths[0]).toContain("/skills/find-root-cause/SKILL.md");
});

test("/root-cause with no words still starts the skill", async ($, on) => {
  const { clock, submittedPrompts } = recordSubmittedPrompts(on);
  on("fs.read", () => ({ value: SKILL_TEXT }));

  await $.command.run(buildRootCauseCommand(""));
  await clock.settle();

  expect(submittedPrompts[0]).toContain("Request: (no arguments)");
});

test("/root-cause names the skill to run when its file cannot be read", async ($, on) => {
  const { clock, submittedPrompts } = recordSubmittedPrompts(on);
  on("fs.read", (_, e) => ({ deny: `ENOENT: ${e.path}` }));

  await $.command.run(buildRootCauseCommand("plan the login crash"));
  await clock.settle();

  expect(submittedPrompts[0]).toContain(
    "Run the root-cause:find-root-cause skill with the Skill tool"
  );
  expect(submittedPrompts[0]).toContain("Request: plan the login crash");
});

test("prompt.autocomplete suggests fix and plan after /root-cause, each with a description", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  const reply = await autocomplete($, "/root-cause ");

  expect(suggestedTexts(reply)).toEqual(["fix", "plan"]);
  expect(
    reply.suggestions.every((suggestion) => Boolean(suggestion.description))
  ).toBe(true);
});

test("prompt.autocomplete filters the routes by the typed token", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  expect(suggestedTexts(await autocomplete($, "/root-cause pl"))).toEqual([
    "plan",
  ]);
});

test("prompt.autocomplete keeps the suggestions other hooks made", async ($, on) => {
  on("prompt.autocomplete", () => ({
    suggestions: [{ text: "earlier", description: "From another hook" }],
  }));

  expect(suggestedTexts(await autocomplete($, "/root-cause "))).toEqual([
    "earlier",
    "fix",
    "plan",
  ]);
});

test("prompt.autocomplete suggests nothing past the first argument or for another command", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  expect(
    suggestedTexts(await autocomplete($, "/root-cause TypeError in "))
  ).toEqual([]);
  expect(suggestedTexts(await autocomplete($, "/root-causes "))).toEqual([]);
  expect(suggestedTexts(await autocomplete($, "/handoff "))).toEqual([]);
});
