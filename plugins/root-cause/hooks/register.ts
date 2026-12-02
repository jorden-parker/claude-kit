import type { EngineInterface, Register } from "claude-code";

const COMMAND_NAME = "root-cause";
const SKILL_NAME = "root-cause:find-root-cause";
const SKILL_FOLDER = "skills/find-root-cause";
const SKILL_FILE = "SKILL.md";
const COMMAND_PREFIX = "/root-cause ";
const ARGUMENT_HINT = "[fix | plan] <the error, or attach a screenshot of it>";
const SUBCOMMAND_SUGGESTIONS = [
  {
    text: "fix",
    description: "Fix the cause in this session, whatever the size",
  },
  {
    text: "plan",
    description: "Save the fix as small plans and change no file",
  },
];
const FRONTMATTER_BLOCK = /^---\r?\n[\s\S]*?\r?\n---\r?\n*/;
const STARTING_MESSAGE = "Finding the root cause…";

const readSkillInstructions = (skillFolder: string, engine: EngineInterface) =>
  engine.fs.read(`${skillFolder}/${SKILL_FILE}`).then(
    (skillText) => String(skillText).replace(FRONTMATTER_BLOCK, "").trim(),
    () => undefined
  );

const buildRootCausePrompt = async (
  engine: EngineInterface,
  commandArguments: string
) => {
  const requestLine = commandArguments
    ? `Request: ${commandArguments}`
    : "Request: (no arguments)";
  const skillFolder = `${engine.plugin.root}/${SKILL_FOLDER}`;
  const instructions = await readSkillInstructions(skillFolder, engine);
  if (instructions === undefined) {
    return `Run the ${SKILL_NAME} skill with the Skill tool, passing the request as its arguments.\n\n${requestLine}`;
  }
  return `Follow these ${SKILL_NAME} instructions (skill folder: ${skillFolder}). ${SKILL_FILE} is included below in full, so do not call the Skill tool or read it again.\n\n${requestLine}\n\n${instructions}`;
};

export const register: Register = (on) => {
  on("session.start", async ($, e, next) => {
    await $.command.register({
      name: COMMAND_NAME,
      description:
        "Find and prove the root cause of an error, then fix it or plan the fix",
      argumentHint: ARGUMENT_HINT,
    });
    return next(e);
  });

  on("command.run", { command: COMMAND_NAME }, async ($, e) => {
    const rootCausePrompt = await buildRootCausePrompt($, e.args.trim());
    $.clock.after(0, () => void $.prompt.submit({ text: rootCausePrompt }));
    return { text: STARTING_MESSAGE };
  });

  on("prompt.autocomplete", async (_, e, next) => {
    const isFirstArgument =
      e.text.startsWith(COMMAND_PREFIX) &&
      e.text.slice(COMMAND_PREFIX.length, e.start).trim() === "";
    if (!isFirstArgument) return next(e);
    const { suggestions } = await next(e);
    const matchingRoutes = SUBCOMMAND_SUGGESTIONS.filter((route) =>
      route.text.startsWith(e.token)
    );
    return { suggestions: [...suggestions, ...matchingRoutes] };
  });
};
