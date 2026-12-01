import type {
  EngineInterface,
  PromptAutocompleteInput,
  Register,
} from "claude-code";
import { listFilesUnder, NOTE_STORES, resolveStoreRoot } from "./note-folders";
import { isContentPreserved, tidyNote } from "./tidy-format";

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
const TIDY_NOTES_COMMAND_PREFIX = `/${COMMAND_NAME} `;
const SUBCOMMAND_SUGGESTIONS = [
  { text: "apply", description: "Write the changes instead of a dry run" },
];

type Formatter = typeof tidyNote;

const describeFailure = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

async function tidyStore(
  engine: EngineInterface,
  store: (typeof NOTE_STORES)[number],
  isApply: boolean,
  problems: string[],
  formatter: Formatter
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
    const result = formatter(before, store.name, path.split("/").pop() ?? "");
    problems.push(...result.problems.map((problem) => `${label}: ${problem}`));
    if (result.text === before) continue;
    if (!isContentPreserved(before, result.text)) {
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

export async function tidyStores(
  engine: EngineInterface,
  isApply: boolean,
  formatter: Formatter = tidyNote
) {
  const problems: string[] = [];
  const reports: StoreReport[] = [];
  for (const store of NOTE_STORES)
    reports.push(await tidyStore(engine, store, isApply, problems, formatter));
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
    ...(problems.length
      ? [
          `Problems (${problems.length}):`,
          ...problems.map((problem) => `  ${problem}`),
        ]
      : []),
  ].join("\n");
}

export async function startTidyNotesSession(engine: EngineInterface) {
  await engine.command.register({
    name: COMMAND_NAME,
    description:
      "Reformat the saved handoffs, project notes, small plans and brainstorms consistently without changing their content; a dry run unless you pass apply",
    argumentHint: "[apply]",
  });
  await engine.tool.register({
    name: TOOL_NAME,
    description:
      "Reformats the Markdown files in the handoffs, project-notes, small-plans and brainstorm stores under ~/.local/share without changing their content. By default a dry run that lists the files that would change and the problems found, writing nothing; with apply true it writes the changed files. Call it for /tidy-notes or when the user asks to tidy, clean up or reformat saved notes.",
    inputSchema: {
      type: "object",
      properties: {
        apply: {
          type: "boolean",
          description: "Write the changes. Leave unset for a dry run.",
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
    const { apply } = e as unknown as { apply?: boolean };
    return { result: await tidyStores($, apply === true) };
  });

  on("command.run", { command: COMMAND_NAME }, async ($, e) => {
    const isApply = APPLY_ARGUMENT.test(e.args.trim());
    const report = await tidyStores($, isApply);
    return { text: report };
  });
};
