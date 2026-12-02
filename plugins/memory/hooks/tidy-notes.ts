import type {
  EngineInterface,
  PromptAutocompleteInput,
  Register,
} from "claude-code";
import { listCodeNames } from "./code-names";
import {
  listFilesUnder,
  listProjectFolders,
  NOTE_STORES,
  resolveStoreRoot,
} from "./note-folders";
import {
  findTitle,
  isContentPreserved,
  tidyNote,
  type TidyStyle,
} from "./tidy-format";
import {
  findTermCandidates,
  type TermCandidate,
  type TitledNote,
} from "./title-candidates";
import { loadTitleTerms, resolveTitleTermsFile } from "./title-case";

type StoreReport = {
  name: string;
  fileCount: number;
  changedPaths: string[];
};

const COMMAND_NAME = "tidy-notes";
const TOOL_NAME = "tidy_notes";
const QUALIFIED_TOOL_NAME = `mcp__memory__${TOOL_NAME}`;
const TIDY_NOTES_TOOL_PATTERN = new RegExp(`^${QUALIFIED_TOOL_NAME}$`);
const APPLY_ARGUMENT = /^apply$/i;
const TERMS_ARGUMENT = /^terms$/i;
const TIDY_NOTES_COMMAND_PREFIX = `/${COMMAND_NAME} `;
const SUBCOMMAND_SUGGESTIONS = [
  { text: "apply", description: "Write the changes instead of a dry run" },
  {
    text: "terms",
    description: "Choose how names and abbreviations are written in titles",
  },
];
const TERMS_DIALOG_HEADER = "Title terms";
const MAX_EXAMPLE_LENGTH = 60;
const MAX_LISTED_WORDS = 12;

type Formatter = typeof tidyNote;

const describeFailure = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

async function tidyStore(
  engine: EngineInterface,
  store: (typeof NOTE_STORES)[number],
  isApply: boolean,
  problems: string[],
  formatter: Formatter,
  style: Required<TidyStyle>,
  notes: TitledNote[]
): Promise<StoreReport> {
  const root = await resolveStoreRoot(engine, store);
  const paths = (await listFilesUnder(engine, root)).filter((path) =>
    path.endsWith(".md")
  );
  const changedPaths: string[] = [];
  for (const path of paths) {
    const label = `${store.name}${path.slice(root.length)}`;
    let before: string;
    try {
      before = String(await engine.fs.read(path));
    } catch (error) {
      problems.push(`${label}: could not read: ${describeFailure(error)}`);
      continue;
    }
    notes.push({ title: findTitle(before, store.name), text: before });
    const result = formatter(
      before,
      store.name,
      path.split("/").pop() ?? "",
      style
    );
    problems.push(...result.problems.map((problem) => `${label}: ${problem}`));
    if (result.text === before) continue;
    if (!isContentPreserved(before, result.text, style.names)) {
      problems.push(`${label}: skipped, tidying would change its content`);
      continue;
    }
    try {
      if (isApply) await engine.fs.write(path, result.text);
    } catch (error) {
      problems.push(`${label}: could not write: ${describeFailure(error)}`);
      continue;
    }
    changedPaths.push(label);
  }
  return { name: store.name, fileCount: paths.length, changedPaths };
}

async function walkStores(
  engine: EngineInterface,
  isApply: boolean,
  formatter: Formatter
) {
  const problems: string[] = [];
  const reports: StoreReport[] = [];
  const notes: TitledNote[] = [];
  const terms = await loadTitleTerms(engine);
  const projectNames = (
    await Promise.all(
      NOTE_STORES.map(async (store) =>
        listProjectFolders(engine, await resolveStoreRoot(engine, store))
      )
    )
  ).flat();
  const names = listCodeNames(terms.values(), projectNames);
  for (const store of NOTE_STORES)
    reports.push(
      await tidyStore(
        engine,
        store,
        isApply,
        problems,
        formatter,
        { terms, names },
        notes
      )
    );
  return {
    problems,
    reports,
    candidates: findTermCandidates(notes, terms, projectNames),
  };
}

const listWords = (candidates: TermCandidate[]) => {
  const listed = candidates
    .slice(0, MAX_LISTED_WORDS)
    .map((candidate) => candidate.word)
    .join(", ");
  const unlistedCount = candidates.length - MAX_LISTED_WORDS;
  return unlistedCount > 0 ? `${listed} and ${unlistedCount} more` : listed;
};

export async function tidyStores(
  engine: EngineInterface,
  isApply: boolean,
  formatter: Formatter = tidyNote
) {
  const { problems, reports, candidates } = await walkStores(
    engine,
    isApply,
    formatter
  );
  const verb = isApply ? "changed" : "would change";
  return [
    isApply ? "Applied." : "Dry run, nothing was written.",
    ...reports.map(
      (report) =>
        `${report.name}: ${report.changedPaths.length} of ${report.fileCount} ${verb}`
    ),
    ...reports.flatMap((report) =>
      report.changedPaths.map((path) => `  ${path}`)
    ),
    ...(candidates.length
      ? [
          `Words that may be names or abbreviations (${candidates.length}): ${listWords(candidates)}`,
          `  Run /${COMMAND_NAME} terms to choose how each is written.`,
        ]
      : []),
    ...(problems.length
      ? [
          `Problems (${problems.length}):`,
          ...problems.map((problem) => `  ${problem}`),
        ]
      : []),
  ].join("\n");
}

const askCasing = (engine: EngineInterface, candidate: TermCandidate) => {
  const example =
    candidate.example.length > MAX_EXAMPLE_LENGTH
      ? `${candidate.example.slice(0, MAX_EXAMPLE_LENGTH)}…`
      : candidate.example;
  return engine.ui.ask(
    candidate.isName
      ? `Is "${candidate.word}" a name that always goes in backticks, as in "${example}"?`
      : `How should "${candidate.word}" be written in titles such as "${example}"?`,
    { header: TERMS_DIALOG_HEADER, options: candidate.choices }
  );
};

const askCasings = async (
  engine: EngineInterface,
  candidates: TermCandidate[]
) => {
  const chosenTerms: string[] = [];
  let askedCount = 0;
  try {
    for (const candidate of candidates) {
      const answer = await askCasing(engine, candidate);
      const [term = ""] = answer.replaceAll("`", "").trim().split(/\s+/);
      askedCount += 1;
      if (term.toLowerCase() === candidate.word) chosenTerms.push(term);
    }
  } catch {
    return { chosenTerms, askedCount };
  }
  return { chosenTerms, askedCount };
};

const saveTitleTerms = async (
  engine: EngineInterface,
  termsFile: string,
  chosenTerms: string[]
) => {
  const existing = String(
    (await engine.fs.read(termsFile).catch(() => "")) ?? ""
  );
  const separator = existing === "" || existing.endsWith("\n") ? "" : "\n";
  await engine.fs.write(
    termsFile,
    `${existing}${separator}${chosenTerms.join("\n")}\n`
  );
};

export async function chooseTitleTerms(engine: EngineInterface) {
  const { candidates } = await walkStores(engine, false, tidyNote);
  const termsFile = await resolveTitleTermsFile(engine);
  if (!candidates.length)
    return `No title word needs a decision. Your terms are in ${termsFile}.`;
  const { chosenTerms, askedCount } = await askCasings(engine, candidates);
  if (chosenTerms.length) await saveTitleTerms(engine, termsFile, chosenTerms);
  const chosenWords = new Set(chosenTerms.map((term) => term.toLowerCase()));
  const undecided = candidates.filter(
    (candidate) => !chosenWords.has(candidate.word)
  );
  return [
    chosenTerms.length
      ? `Saved ${chosenTerms.length} to ${termsFile}: ${chosenTerms.join(", ")}`
      : `Nothing was saved to ${termsFile}.`,
    ...(undecided.length
      ? [`Still undecided (${undecided.length}): ${listWords(undecided)}`]
      : []),
    ...(askedCount === 0
      ? [
          "The question dialog did not open. Add each word to that file yourself, one per line, in the casing it should keep.",
        ]
      : []),
    ...(chosenTerms.length
      ? [`Run /${COMMAND_NAME} to see which titles would change.`]
      : []),
  ].join("\n");
}

export async function startTidyNotesSession(engine: EngineInterface) {
  await engine.command.register({
    name: COMMAND_NAME,
    description:
      "Reformat the saved handoffs, project notes, small plans and brainstorms consistently without changing their content; a dry run unless you pass apply, and terms asks how names and abbreviations are written in titles",
    argumentHint: "[apply | terms]",
  });
  await engine.tool.register({
    name: TOOL_NAME,
    description:
      "Reformats the Markdown files in the handoffs, project-notes, small-plans and brainstorm stores under ~/.local/share without changing their content, puts each title in title case, and puts known lowercase hyphenated names (project folder names and such lines in the terms file) in backticks. Abbreviations and product names take their casing from a built-in list plus the user's own terms in ~/.config/claude-kit/title-terms.txt, one per line. By default a dry run that lists the files that would change and the problems found, writing nothing; with apply true it writes the changed files. With terms true it asks the user about words that may be names or abbreviations, and about hyphenated words the notes backtick only sometimes, and saves each answer to that file. Call it for /tidy-notes or when the user asks to tidy, clean up or reformat saved notes.",
    inputSchema: {
      type: "object",
      properties: {
        apply: {
          type: "boolean",
          description: "Write the changes. Leave unset for a dry run.",
        },
        terms: {
          type: "boolean",
          description:
            "Instead of tidying, ask the user how each title word that may be a name or an abbreviation is written, and save the answers to the terms file.",
        },
      },
    },
    isDeferred: true,
  });
}

export const autocompleteTidyNotes = (e: PromptAutocompleteInput) => {
  const isFirstTidyNotesArgument =
    e.text.startsWith(TIDY_NOTES_COMMAND_PREFIX) &&
    e.start === TIDY_NOTES_COMMAND_PREFIX.length;
  if (!isFirstTidyNotesArgument) return undefined;
  return SUBCOMMAND_SUGGESTIONS.filter((subcommand) =>
    subcommand.text.startsWith(e.token)
  );
};

export const registerTidyNotes: Register = (on) => {
  on("tool.call", { tool: TIDY_NOTES_TOOL_PATTERN }, async ($, e) => {
    const { apply, terms } = e as unknown as {
      apply?: boolean;
      terms?: boolean;
    };
    if (terms === true) return { result: await chooseTitleTerms($) };
    return { result: await tidyStores($, apply === true) };
  });

  on("command.run", { command: COMMAND_NAME }, async ($, e) => {
    const action = e.args.trim();
    if (TERMS_ARGUMENT.test(action)) return { text: await chooseTitleTerms($) };
    return { text: await tidyStores($, APPLY_ARGUMENT.test(action)) };
  });
};
