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

test("prompt.autocomplete suggests fix and plan after /diagnose, each with a description", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  const reply = await autocomplete($, "/diagnose ");

  expect(suggestedTexts(reply)).toEqual(["fix", "plan"]);
  expect(
    reply.suggestions.every((suggestion) => Boolean(suggestion.description))
  ).toBe(true);
});

test("prompt.autocomplete suggests the routes after the skill's full name", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  expect(suggestedTexts(await autocomplete($, "/diagnose:diagnose "))).toEqual([
    "fix",
    "plan",
  ]);
});

test("prompt.autocomplete filters the routes by the typed token", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  expect(suggestedTexts(await autocomplete($, "/diagnose pl"))).toEqual([
    "plan",
  ]);
});

test("prompt.autocomplete keeps the suggestions other hooks made", async ($, on) => {
  on("prompt.autocomplete", () => ({
    suggestions: [{ text: "earlier", description: "From another hook" }],
  }));

  expect(suggestedTexts(await autocomplete($, "/diagnose "))).toEqual([
    "earlier",
    "fix",
    "plan",
  ]);
});

test("prompt.autocomplete suggests nothing past the first argument or for another command", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  expect(
    suggestedTexts(await autocomplete($, "/diagnose TypeError in "))
  ).toEqual([]);
  expect(suggestedTexts(await autocomplete($, "/diagnosis "))).toEqual([]);
  expect(suggestedTexts(await autocomplete($, "/handoff "))).toEqual([]);
});
