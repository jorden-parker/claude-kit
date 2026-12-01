import { COMMAND_START, GIT_OPTIONS } from "./bash-guard.ts";
import { deny, type HookEvent, type HookResult } from "./types.ts";

const COMMIT = new RegExp(`${COMMAND_START}git\\s+${GIT_OPTIONS}commit\\b`);
const QUOTED_TEXT = /'[^']*'|"(?:[^"\\]|\\.)*"/g;
const MESSAGE_FLAG =
  /(?:^|\s)(?:-[a-zA-Z]*m|--message)[\s=]*("(?:[^"\\]|\\.)*"|'[^']*')/g;
const HEREDOC_OPENING = /^\$\(cat\s+<<-?\s*['"]?\w+['"]?\n/;
const HEREDOC_CLOSING = /\n\s*\w+\s*\n?\s*\)\s*$/;
const TRAILER = /^[\w-]+-by: \S/i;
const TITLE_CASED_WORD = /\b[A-Z][a-z]+\b/g;

function messageText(quotedMessage: string): string {
  const unquoted = quotedMessage.slice(1, -1);
  if (!HEREDOC_OPENING.test(unquoted)) return unquoted;
  return unquoted.replace(HEREDOC_OPENING, "").replace(HEREDOC_CLOSING, "");
}

function messageLines(command: string): string[] {
  return [...command.matchAll(MESSAGE_FLAG)]
    .flatMap((match) => messageText(match[1]).split("\n"))
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function messageProblems(lines: string[]): string[] {
  const [subject = "", ...laterLines] = lines;
  const titleCasedWords = [...new Set(subject.match(TITLE_CASED_WORD) ?? [])];
  const hasDescription = laterLines.some((line) => !TRAILER.test(line));
  return [
    ...(titleCasedWords.length > 0
      ? [`Write these words in lower case: ${titleCasedWords.join(", ")}.`]
      : []),
    ...(hasDescription
      ? ["Remove the description: every line after the subject."]
      : []),
  ];
}

export function decide(event: HookEvent): HookResult {
  const command = event.tool_input?.command ?? "";
  if (process.env.GUARDS_COMMIT_MESSAGE_GUARD === "0") return null;
  if (!COMMIT.test(command.replace(QUOTED_TEXT, "''"))) return null;
  const problems = messageProblems(messageLines(command));
  if (problems.length === 0) return null;
  return deny(
    `A commit message is one lower-case subject line. ${problems.join(" ")} A trailer such as Co-Authored-By may stay.`
  );
}
