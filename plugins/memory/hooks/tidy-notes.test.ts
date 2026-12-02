import type {
  EngineInterface,
  On,
  PromptAutocompleteInput,
  PromptAutocompleteResult,
} from "claude-code";
import { expect, mock, test, type Engine } from "claude-code/testing";
import { tidyStores } from "./tidy-notes";

const TIDY_TOOL = "mcp__memory__tidy_notes";
const SHARE = "/home/tester/.local/share";
const MESSY_NOTE = "---\ntitle: T\n---\nbody \n* item\n";
const TIDY_NOTE = "---\ntitle: T\n---\n\nbody\n- item\n";
const CLEAN_BRAINSTORM = "# One\n\ntext\n";

type Recorded = {
  files: Map<string, string>;
  writes: string[];
  submittedPrompts: string[];
};

const mockEngine = (
  on: On,
  seededFiles: Record<string, string>,
  environment: Record<string, string> = {},
  odd: {
    linkNames?: string[];
    unreadable?: string[];
    unwritable?: string[];
  } = {}
): Recorded => {
  const recorded: Recorded = {
    files: new Map(Object.entries(seededFiles)),
    writes: [],
    submittedPrompts: [],
  };
  on("env.get", (_, e) => ({
    value: { HOME: "/home/tester", ...environment }[e.name],
  }));
  on("fs.read", (_, e) => {
    if (odd.unreadable?.includes(e.path)) return { deny: "permission denied" };
    return { value: recorded.files.get(e.path) ?? "" };
  });
  on("fs.write", (_, e) => {
    if (odd.unwritable?.includes(e.path)) return { deny: "disk full" };
    recorded.files.set(e.path, e.text);
    recorded.writes.push(e.path);
    return { value: undefined };
  });
  on("fs.list", (_, e) => {
    const childNames = new Map<string, "file" | "dir">();
    for (const path of recorded.files.keys()) {
      if (!path.startsWith(`${e.path}/`)) continue;
      const [childName, ...deeper] = path.slice(e.path.length + 1).split("/");
      childNames.set(childName ?? "", deeper.length ? "dir" : "file");
    }
    return {
      value: [...childNames].map(([name, kind]) => ({
        name,
        kind: odd.linkNames?.includes(name) ? "other" : kind,
        size: 0,
        mtimeMs: 0,
        isLink: false,
      })),
    };
  });
  on("prompt.submit", (_, e) => {
    recorded.submittedPrompts.push(e.text);
    return { text: e.text };
  });
  return recorded;
};

const callTool = ($: Engine, toolInput: object = {}) =>
  $.tool.call({ tool: TIDY_TOOL, ...toolInput } as never) as Promise<{
    result?: string;
  }>;

const seededStores = {
  [`${SHARE}/handoffs/repo/001-a.md`]: MESSY_NOTE,
  [`${SHARE}/project-notes/repo/fact/2026-01-01-b.md`]: TIDY_NOTE,
  [`${SHARE}/brainstorm/repo/idea.md`]: CLEAN_BRAINSTORM,
  [`${SHARE}/brainstorm/repo/picture.png`]: "not markdown  \n",
};

test("a dry run reports what would change and writes nothing", async ($, on) => {
  const { writes } = mockEngine(on, seededStores);

  const reply = await callTool($);

  expect(writes).toEqual([]);
  expect(reply.result).toContain("Dry run");
  expect(reply.result).toContain("handoffs: 1 of 1 would change");
  expect(reply.result).toContain("handoffs/repo/001-a.md");
  expect(reply.result).toContain("project-notes: 0 of 1 would change");
  expect(reply.result).toContain("brainstorm: 0 of 1 would change");
});

test("apply writes the changed files only and leaves non-markdown alone", async ($, on) => {
  const { files, writes } = mockEngine(on, seededStores);

  const reply = await callTool($, { apply: true });

  expect(writes).toEqual([`${SHARE}/handoffs/repo/001-a.md`]);
  expect(files.get(`${SHARE}/handoffs/repo/001-a.md`)).toBe(TIDY_NOTE);
  expect(files.get(`${SHARE}/brainstorm/repo/picture.png`)).toBe(
    "not markdown  \n"
  );
  expect(reply.result).toContain("handoffs: 1 of 1 changed");
});

test("a store folder that does not exist is skipped silently", async ($, on) => {
  mockEngine(on, {});

  const reply = await callTool($);

  expect(reply.result).toContain("handoffs: 0 of 0 would change");
  expect(reply.result).not.toContain("Problems");
});

test("store folders follow the environment overrides", async ($, on) => {
  mockEngine(
    on,
    { "/elsewhere/repo/a.md": MESSY_NOTE },
    { HANDOFFS_DIR: "/elsewhere" }
  );

  const reply = await callTool($);

  expect(reply.result).toContain("handoffs: 1 of 1 would change");
});

test("problems are listed with their file", async ($, on) => {
  mockEngine(on, { [`${SHARE}/brainstorm/repo/Bad Name.md`]: "# One\n" });

  const reply = await callTool($);

  expect(reply.result).toContain("Problems (1)");
  expect(reply.result).toContain("brainstorm/repo/Bad Name.md: file name");
});

test("the content guard skips a file whose lines would change", async () => {
  const written: string[] = [];
  const fakeEngine = {
    env: {
      get: async (name: string) =>
        name === "HOME" ? "/home/tester" : undefined,
    },
    fs: {
      list: async (path: string) =>
        path === `${SHARE}/brainstorm`
          ? [
              {
                name: "odd.md",
                kind: "file",
                size: 0,
                mtimeMs: 0,
                isLink: false,
              },
            ]
          : [],
      read: async () => "# One\n\nkeep\nlose\n",
      write: async (path: string) => void written.push(path),
    },
  } as unknown as EngineInterface;
  const dropLine = (text: string) => ({
    text: text.replace("lose\n", ""),
    problems: [],
  });

  const report = await tidyStores(fakeEngine, true, dropLine);

  expect(written).toEqual([]);
  expect(report).toContain("Problems (1)");
  expect(report).toContain(
    "brainstorm/odd.md: skipped, tidying would change its content"
  );
});

test("a file that cannot be read becomes a problem and the walk goes on", async ($, on) => {
  const { files } = mockEngine(
    on,
    {
      [`${SHARE}/handoffs/repo/001-a.md`]: MESSY_NOTE,
      [`${SHARE}/handoffs/repo/002-b.md`]: MESSY_NOTE,
    },
    {},
    { unreadable: [`${SHARE}/handoffs/repo/001-a.md`] }
  );

  const reply = await callTool($, { apply: true });

  expect(files.get(`${SHARE}/handoffs/repo/002-b.md`)).toBe(TIDY_NOTE);
  expect(reply.result).toContain("handoffs: 1 of 2 changed");
  expect(reply.result).toContain("handoffs/repo/001-a.md: could not read: ");
  expect(reply.result).toContain("permission denied");
});

test("a file that cannot be written becomes a problem and the walk goes on", async ($, on) => {
  const { files } = mockEngine(
    on,
    {
      [`${SHARE}/handoffs/repo/001-a.md`]: MESSY_NOTE,
      [`${SHARE}/handoffs/repo/002-b.md`]: MESSY_NOTE,
    },
    {},
    { unwritable: [`${SHARE}/handoffs/repo/001-a.md`] }
  );

  const reply = await callTool($, { apply: true });

  expect(files.get(`${SHARE}/handoffs/repo/002-b.md`)).toBe(TIDY_NOTE);
  expect(reply.result).toContain("handoffs/repo/001-a.md: could not write: ");
  expect(reply.result).toContain("handoffs: 1 of 2 changed");
});

test("symbolic links and other non-regular entries are not read", async ($, on) => {
  mockEngine(
    on,
    { [`${SHARE}/handoffs/repo/link.md`]: MESSY_NOTE },
    {},
    { linkNames: ["link.md"] }
  );

  const reply = await callTool($);

  expect(reply.result).toContain("handoffs: 0 of 0 would change");
});

test("an empty environment override falls back to the default folder", async ($, on) => {
  mockEngine(
    on,
    { [`${SHARE}/handoffs/repo/001-a.md`]: MESSY_NOTE },
    { HANDOFFS_DIR: "" }
  );

  const reply = await callTool($);

  expect(reply.result).toContain("handoffs: 1 of 1 would change");
});

const runCommand = async (
  $: Engine,
  on: On,
  commandArguments: string,
  seededFiles: Record<string, string> = seededStores
) => {
  const clock = mock.clock(on);
  const recorded = mockEngine(on, seededFiles);
  const reply = await $.command.run({
    command: "tidy-notes",
    args: commandArguments,
  } as never);
  await clock.settle();
  return { reply, ...recorded };
};

test("/tidy-notes runs a dry run directly without submitting a prompt", async ($, on) => {
  const { reply, writes, submittedPrompts } = await runCommand($, on, "");

  expect(submittedPrompts).toEqual([]);
  expect(writes).toEqual([]);
  expect(reply.text).toContain("Dry run, nothing was written.");
  expect(reply.text).toContain("handoffs: 1 of 1 would change");
});

test("/tidy-notes apply writes changed files directly without submitting a prompt", async ($, on) => {
  const { reply, files, writes, submittedPrompts } = await runCommand(
    $,
    on,
    "apply"
  );

  expect(submittedPrompts).toEqual([]);
  expect(writes).toEqual([`${SHARE}/handoffs/repo/001-a.md`]);
  expect(files.get(`${SHARE}/handoffs/repo/001-a.md`)).toBe(TIDY_NOTE);
  expect(reply.text).toContain("Applied.");
  expect(reply.text).toContain("handoffs: 1 of 1 changed");
});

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

test("typing the first word after /tidy-notes suggests apply and terms", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  const reply = await autocomplete($, "/tidy-notes ");

  expect(suggestedTexts(reply)).toEqual(["apply", "terms"]);
});

test("a partly typed /tidy-notes action narrows the suggestions", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  const matchingReply = await autocomplete($, "/tidy-notes ap");
  const otherReply = await autocomplete($, "/tidy-notes x");

  expect(suggestedTexts(matchingReply)).toEqual(["apply"]);
  expect(suggestedTexts(await autocomplete($, "/tidy-notes te"))).toEqual([
    "terms",
  ]);
  expect(suggestedTexts(otherReply)).toEqual([]);
});

test("later words, other words and other commands get no /tidy-notes suggestions", async ($, on) => {
  on("prompt.autocomplete", () => ({ suggestions: [] }));

  const laterWordReply = await autocomplete($, "/tidy-notes apply ap");
  const otherReply = await autocomplete($, "/optimize ap");
  const commandReply = await autocomplete($, "/tidy-notes");

  expect(suggestedTexts(laterWordReply)).toEqual([]);
  expect(suggestedTexts(otherReply)).toEqual([]);
  expect(suggestedTexts(commandReply)).toEqual([]);
});

const UNCASED_TITLE_NOTE = "---\ntitle: add cl stats to the api\n---\n\nbody\n";

test("a title is cased with the built-in terms when there is no terms file", async ($, on) => {
  const { files } = mockEngine(on, {
    [`${SHARE}/handoffs/repo/001-a.md`]: UNCASED_TITLE_NOTE,
    [`${SHARE}/brainstorm/repo/plan.md`]: "# plan: fix the ui\n",
  });

  const reply = await callTool($, { apply: true });

  expect(files.get(`${SHARE}/handoffs/repo/001-a.md`)).toBe(
    "---\ntitle: Add Cl Stats to the API\n---\n\nbody\n"
  );
  expect(files.get(`${SHARE}/brainstorm/repo/plan.md`)).toBe(
    "# Plan: Fix the UI\n"
  );
  expect(reply.result).not.toContain("Problems");
});

test("a title follows the terms file in the home folder", async ($, on) => {
  const { files } = mockEngine(on, {
    [`${SHARE}/handoffs/repo/001-a.md`]: UNCASED_TITLE_NOTE,
    "/home/tester/.config/claude-kit/title-terms.txt": "# commands\ncl\n",
  });

  await callTool($, { apply: true });

  expect(files.get(`${SHARE}/handoffs/repo/001-a.md`)).toBe(
    "---\ntitle: Add cl Stats to the API\n---\n\nbody\n"
  );
});

test("the terms file follows its environment override", async ($, on) => {
  const { files } = mockEngine(
    on,
    {
      [`${SHARE}/handoffs/repo/001-a.md`]: UNCASED_TITLE_NOTE,
      "/elsewhere/terms.txt": "CL\n",
      "/home/tester/.config/claude-kit/title-terms.txt": "cl\n",
    },
    { TITLE_TERMS_FILE: "/elsewhere/terms.txt" }
  );

  await callTool($, { apply: true });

  expect(files.get(`${SHARE}/handoffs/repo/001-a.md`)).toBe(
    "---\ntitle: Add CL Stats to the API\n---\n\nbody\n"
  );
});

test("a terms file that cannot be read leaves the built-in terms", async ($, on) => {
  const termsFile = "/home/tester/.config/claude-kit/title-terms.txt";
  const { files } = mockEngine(
    on,
    {
      [`${SHARE}/handoffs/repo/001-a.md`]: UNCASED_TITLE_NOTE,
      [termsFile]: "cl\n",
    },
    {},
    { unreadable: [termsFile] }
  );

  const reply = await callTool($, { apply: true });

  expect(files.get(`${SHARE}/handoffs/repo/001-a.md`)).toBe(
    "---\ntitle: Add Cl Stats to the API\n---\n\nbody\n"
  );
  expect(reply.result).not.toContain("Problems");
});

const TERMS_FILE = "/home/tester/.config/claude-kit/title-terms.txt";
const COMMAND_NOTE =
  "---\ntitle: add cl stats\n---\n\nRun `cl stats` and then `cl logs --tail`.\n";
const ACRONYM_NOTE =
  "---\ntitle: pin the mlq downloads\n---\n\nMLQ is slow. Pin MLQ.\n";
const candidateStores = {
  [`${SHARE}/handoffs/repo/001-a.md`]: COMMAND_NOTE,
  [`${SHARE}/handoffs/repo/002-b.md`]: ACRONYM_NOTE,
};

const answerQuestions = (on: On, answers: Record<string, string>) => {
  const askedOptions: Record<string, string[]> = {};
  on("tool.call", { tool: "AskUserQuestion" }, (_, e) => {
    if (e.tool !== "AskUserQuestion") return { deny: "Not a question." };
    const [asked] = e.questions;
    if (!asked) return { deny: "No question was asked." };
    askedOptions[asked.question] = asked.options.map((option) => option.label);
    const word = /"([^"]+)"/.exec(asked.question)?.[1] ?? "";
    const answer = answers[word];
    if (answer === undefined) return { deny: "The user dismissed the dialog." };
    return {
      result: {
        questions: e.questions,
        answers: { [asked.question]: answer },
      },
    };
  });
  return askedOptions;
};

const runTidyNotes = ($: Engine, args: string) =>
  $.command.run({ command: "tidy-notes", args } as never) as Promise<{
    text?: string;
  }>;

test("a dry run names the title words that may be names or abbreviations", async ($, on) => {
  const { writes } = mockEngine(on, candidateStores);

  const reply = await callTool($);

  expect(reply.result).toContain(
    "Words that may be names or abbreviations (2): cl, mlq"
  );
  expect(reply.result).toContain("Run /tidy-notes terms");
  expect(writes).toEqual([]);
});

test("a dry run with no such words says nothing about terms", async ($, on) => {
  mockEngine(on, seededStores);

  const reply = await callTool($);

  expect(reply.result).not.toContain("names or abbreviations");
});

test("/tidy-notes terms asks about each word once and saves the answers", async ($, on) => {
  const { files, writes } = mockEngine(on, {
    ...candidateStores,
    [TERMS_FILE]: "# mine\npi",
  });
  const askedOptions = answerQuestions(on, { cl: "cl", mlq: "MLQ" });

  const reply = await runTidyNotes($, "terms");

  expect(Object.keys(askedOptions)).toEqual([
    'How should "cl" be written in titles such as "add cl stats"?',
    'How should "mlq" be written in titles such as "pin the mlq downloads"?',
  ]);
  expect(Object.values(askedOptions)).toEqual([
    ["cl", "CL", "Cl"],
    ["MLQ", "mlq", "Mlq"],
  ]);
  expect(files.get(TERMS_FILE)).toBe("# mine\npi\ncl\nMLQ\n");
  expect(writes).toEqual([TERMS_FILE]);
  expect(reply.text).toContain(`Saved 2 to ${TERMS_FILE}: cl, MLQ`);
  expect(reply.text).not.toContain("Still undecided");

  const secondReply = await runTidyNotes($, "terms");
  const applied = await runTidyNotes($, "apply");

  expect(secondReply.text).toContain("No title word needs a decision");
  expect(applied.text).not.toContain("names or abbreviations");
  expect(files.get(`${SHARE}/handoffs/repo/001-a.md`)).toContain(
    "title: Add cl Stats"
  );
  expect(files.get(`${SHARE}/handoffs/repo/002-b.md`)).toContain(
    "title: Pin the MLQ Downloads"
  );
});

test("a dismissed question keeps the earlier answers and lists the rest", async ($, on) => {
  const { files } = mockEngine(on, candidateStores);
  answerQuestions(on, { cl: "Cl" });

  const reply = await runTidyNotes($, "terms");

  expect(files.get(TERMS_FILE)).toBe("Cl\n");
  expect(reply.text).toContain(`Saved 1 to ${TERMS_FILE}: Cl`);
  expect(reply.text).toContain("Still undecided (1): mlq");
});

test("a typed answer that is another word is not saved", async ($, on) => {
  const { files } = mockEngine(on, candidateStores);
  answerQuestions(on, { cl: "skip", mlq: " mLQ " });

  const reply = await runTidyNotes($, "terms");

  expect(files.get(TERMS_FILE)).toBe("mLQ\n");
  expect(reply.text).toContain("Still undecided (1): cl");
});

test("with no dialog nothing is saved and the words are listed", async ($, on) => {
  const { writes } = mockEngine(on, candidateStores);
  answerQuestions(on, {});

  const reply = await callTool($, { terms: true });

  expect(writes).toEqual([]);
  expect(reply.result).toContain(`Nothing was saved to ${TERMS_FILE}.`);
  expect(reply.result).toContain("Still undecided (2): cl, mlq");
  expect(reply.result).toContain("The question dialog did not open");
});

test("the tool asks about terms when terms is true", async ($, on) => {
  const { files } = mockEngine(on, candidateStores);
  answerQuestions(on, { cl: "cl", mlq: "MLQ" });

  const reply = await callTool($, { terms: true });

  expect(files.get(TERMS_FILE)).toBe("cl\nMLQ\n");
  expect(reply.result).toContain("Run /tidy-notes to see");
});

const NAMED_NOTE =
  "---\ntitle: fix the claude-kit doctor\n---\n\nIn claude-kit the `bash-trim` hook runs. Then bash-trim stops.\n";

test("apply puts project folder names in backticks", async ($, on) => {
  const { files } = mockEngine(on, {
    [`${SHARE}/handoffs/claude-kit/001-a.md`]: NAMED_NOTE,
    [`${SHARE}/brainstorm/other-repo/plan.md`]: "# Plan: move other-repo\n",
  });

  const reply = await callTool($, { apply: true });

  expect(files.get(`${SHARE}/handoffs/claude-kit/001-a.md`)).toBe(
    "---\ntitle: Fix the `claude-kit` Doctor\n---\n\nIn `claude-kit` the `bash-trim` hook runs. Then bash-trim stops.\n"
  );
  expect(files.get(`${SHARE}/brainstorm/other-repo/plan.md`)).toBe(
    "# Plan: Move `other-repo`\n"
  );
  expect(reply.result).toContain(
    "Words that may be names or abbreviations (1): bash-trim"
  );
  expect(reply.result).not.toContain("Problems");
});

test("a lowercase hyphenated line in the terms file is a name that gets backticks", async ($, on) => {
  const { files } = mockEngine(on, {
    [`${SHARE}/handoffs/claude-kit/001-a.md`]: NAMED_NOTE,
    [TERMS_FILE]: "bash-trim\n",
  });

  const reply = await callTool($, { apply: true });

  expect(files.get(`${SHARE}/handoffs/claude-kit/001-a.md`)).toContain(
    "the `bash-trim` hook runs. Then `bash-trim` stops."
  );
  expect(reply.result).not.toContain("names or abbreviations");
});

test("/tidy-notes terms asks whether a hyphenated word is a name and saves either answer", async ($, on) => {
  const { files } = mockEngine(on, {
    [`${SHARE}/handoffs/claude-kit/001-a.md`]: NAMED_NOTE,
    [`${SHARE}/handoffs/claude-kit/002-b.md`]:
      "---\ntitle: T\n---\n\nA `first-token` time and a first-token count.\n",
  });
  const askedOptions = answerQuestions(on, {
    "bash-trim": "`bash-trim` (a name)",
    "first-token": "First-Token (ordinary words)",
  });

  const reply = await runTidyNotes($, "terms");

  expect(askedOptions).toEqual({
    'Is "bash-trim" a name that always goes in backticks, as in "…h-trim` hook runs. Then bash-trim stops."?':
      ["`bash-trim` (a name)", "Bash-Trim (ordinary words)"],
    'Is "first-token" a name that always goes in backticks, as in "…first-token` time and a first-token count."?':
      ["`first-token` (a name)", "First-Token (ordinary words)"],
  });
  expect(files.get(TERMS_FILE)).toBe("bash-trim\nFirst-Token\n");
  expect(reply.text).toContain("bash-trim, First-Token");

  const applied = await runTidyNotes($, "apply");

  expect(applied.text).not.toContain("names or abbreviations");
  expect(files.get(`${SHARE}/handoffs/claude-kit/001-a.md`)).toContain(
    "Then `bash-trim` stops."
  );
  expect(files.get(`${SHARE}/handoffs/claude-kit/002-b.md`)).toContain(
    "A `first-token` time and a first-token count."
  );
});
