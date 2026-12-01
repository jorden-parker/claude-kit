import { transcriptTail } from "./browser-check.ts";
import type { HookEvent, HookResult } from "./types.ts";

const MAX_TRANSCRIPT_BYTES = 20_000_000;

type TranscriptBlock = { type?: string; text?: unknown };
type TranscriptLine = { message?: { role?: string; content?: unknown } };

function parseLine(line: string): TranscriptLine | undefined {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

function lastReplyLines(transcript: string): string[] {
  let lastText: string[] = [];
  for (const line of transcript.split("\n")) {
    const message = parseLine(line)?.message;
    if (message?.role !== "assistant" || !Array.isArray(message.content))
      continue;
    const texts = (message.content as TranscriptBlock[])
      .filter(
        (block) => block?.type === "text" && typeof block.text === "string"
      )
      .map((block) => block.text as string);
    if (texts.length > 0) lastText = texts;
  }
  return lastText.flatMap((text) => text.split("\n"));
}

export function blockOnceOnReplyLine(
  optOutVariable: string,
  isBlockedLine: (line: string) => boolean,
  stderr: string
) {
  const isOff = (event: HookEvent) =>
    process.env[optOutVariable] === "0" || event.stop_hook_active === true;

  const decideFromReply = (
    event: HookEvent,
    transcript: string
  ): HookResult => {
    if (isOff(event)) return null;
    if (!lastReplyLines(transcript).some(isBlockedLine)) return null;
    return { exitCode: 2, stderr };
  };

  const decideFromTranscript = (
    event: HookEvent,
    maxBytes = MAX_TRANSCRIPT_BYTES
  ): HookResult => {
    if (!event.transcript_path || isOff(event)) return null;
    return decideFromReply(
      event,
      transcriptTail(event.transcript_path, maxBytes)
    );
  };

  return { decideFromReply, decideFromTranscript };
}
