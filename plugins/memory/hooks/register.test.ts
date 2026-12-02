import type {
  PromptAutocompleteInput,
  PromptAutocompleteResult,
} from "claude-code";
import { expect, test, type Engine } from "claude-code/testing";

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

test("session.start registers all memory commands and deferred tools", async ($, on) => {
  const commands: string[] = [];
  const tools: { name: string; isDeferred?: boolean }[] = [];
  on("command.register", (_, e) => {
    commands.push(e.name);
    return { value: { command: e.name } };
  });
  on("tool.register", (_, e) => {
    tools.push({ name: e.name, isDeferred: e.isDeferred });
    return { value: { tool: e.name } };
  });
  on("store.get", () => ({ value: undefined }));
  on("session.start", (_, e) => ({ cwd: e.cwd }));

  await $.session.start({
    cwd: "/repo",
    surface: "terminal",
    isInteractive: true,
  });

  expect(commands).toEqual([
    "handoff",
    "project-note",
    "project-notes",
    "tidy-notes",
  ]);
  expect(tools.map((tool) => tool.name)).toEqual([
    "write_project_note",
    "list_legacy_notes",
    "audit_note_folders",
    "move_note_folder",
    "tidy_notes",
  ]);
  expect(tools.every((tool) => tool.isDeferred === true)).toBe(true);
});

test("prompt.autocomplete suggests subcommands for /handoff, /project-notes and /tidy-notes", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  expect(suggestedTexts(await autocomplete($, "/handoff "))).toEqual([
    "save",
    "list",
    "resume",
  ]);
  expect(suggestedTexts(await autocomplete($, "/project-notes "))).toEqual([
    "organise",
    "edit",
    "audit",
  ]);
  expect(suggestedTexts(await autocomplete($, "/tidy-notes "))).toEqual([
    "apply",
    "terms",
  ]);
});

test("agent.offer hides memory:recap from the model and allows other agents", async ($, on) => {
  on("agent.offer", () => ({ isOffered: true }));

  const recapOffer = await $.agent.offer({
    agent: "memory:recap",
    description: "Writes the session recap",
    source: "plugin",
    provider: { plugin: "memory", tier: "user" },
  });
  const otherOffer = await $.agent.offer({
    agent: "Explore",
    description: "Explores the codebase",
    source: "built-in",
    provider: { plugin: "engine", tier: "core" },
  });

  expect(recapOffer.isOffered).toBe(false);
  expect(otherOffer.isOffered).toBe(true);
});
