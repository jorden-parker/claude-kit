import { blockOnceOnReplyLine } from "./reply-guard.ts";

const UNCHECKED_LABEL =
  /^[\s>*_-]*(?:not (?:checked|verified|tested)|unchecked|unverified)\b/i;
const UNCHECKED_ADMISSION =
  /\bI (?:did not|didn't|have not|haven't) (?:check|verify|test|confirm)/i;
const NOTHING_UNCHECKED = /\b(?:nothing|none)\b/i;
const STDERR =
  "Your reply names things you did not check. Check them now with the tools you have, then give the plan or answer from what you found. Keep a not-checked line only for something you cannot check from here, and say why.";

const leavesSomethingUnchecked = (line: string) =>
  (UNCHECKED_LABEL.test(line) || UNCHECKED_ADMISSION.test(line)) &&
  !NOTHING_UNCHECKED.test(line);

export const {
  decideFromReply: decideUncheckedFromReply,
  decideFromTranscript: decideUncheckedFromTranscript,
} = blockOnceOnReplyLine(
  "GUARDS_UNCHECKED_GUARD",
  leavesSomethingUnchecked,
  STDERR
);
