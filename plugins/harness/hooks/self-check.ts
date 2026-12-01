import { blockOnceOnReplyLine } from "./reply-guard.ts";

const RUN_VERB = /\b(?:run|re-?run|execute|try)\b/i;
const CHECK_WORD =
  /\b(?:tests?|typecheck|tsc|lint|build|pytest|vitest|jest|cargo|npm|pnpm|bun|yarn|make)\b/i;
const USER_CUE =
  /(?:next:|please|you can|can you|could you|you should|to confirm|to verify)/i;
const USER_COMMAND_MARK = "`!";
const STDERR =
  "Your reply asks the user to run a check. Run it yourself, or send it to harness:worker, then report the command and its result line. Ask the user only for steps that need them (interactive login, device, credentials) as a `! <command>` line.";

const asksUserToRunCheck = (line: string) =>
  !line.includes(USER_COMMAND_MARK) &&
  RUN_VERB.test(line) &&
  CHECK_WORD.test(line) &&
  USER_CUE.test(line);

export const { decideFromReply, decideFromTranscript } = blockOnceOnReplyLine(
  "GUARDS_SELF_CHECK",
  asksUserToRunCheck,
  STDERR
);
