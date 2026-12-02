import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hookLogPath } from "./run.ts";
import { listTranscripts } from "./transcript-sync.ts";

const STOP_BLOCK_EXIT_CODE = 2;
const LOGGED_BLOCK = /"deny"|"exitCode":2/;
const HARNESS_HOOK_RUNNER = "hooks/run.ts";

function jsonRows(
  path: string,
  marker: string | RegExp
): Record<string, any>[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) =>
      typeof marker === "string" ? line.includes(marker) : marker.test(line)
    )
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
}

function hookName(error: string): string {
  const command = /^\[(.*?)\]: /s.exec(error)?.[1] ?? error;
  return (
    command
      .replaceAll('"', "")
      .trim()
      .split(/[/\s]+/)
      .pop() ?? ""
  ).replace(/\.sh$/, "");
}

function countBy(names: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return counts;
}

function describeCounts(label: string, names: string[]): string {
  const parts = [...countBy(names)]
    .sort(([, first], [, second]) => second - first)
    .map(([name, count]) => `${name} ${count}`);
  return `${label}: ${names.length}${parts.length ? " (" + parts.join(", ") + ")" : ""}`;
}

export function formatHookBlocks(userHome: string, sessions: string[]): string {
  const wanted = new Set(sessions);
  const loggedBlocks = jsonRows(hookLogPath(userHome), LOGGED_BLOCK).filter(
    (row) => wanted.has(row.session)
  );
  const denials = loggedBlocks
    .filter((row) => row.decision === "deny")
    .map((row) => String(row.hook));
  const harnessStops = loggedBlocks
    .filter((row) => row.exitCode === STOP_BLOCK_EXIT_CODE)
    .map((row) => String(row.hook));
  const roots = new Set([
    join(userHome, ".claude/projects"),
    ...(process.env.CLAUDE_CONFIG_DIR
      ? [join(process.env.CLAUDE_CONFIG_DIR, "projects")]
      : []),
  ]);
  const otherStops = [...roots]
    .flatMap((root) => listTranscripts(root, true))
    .filter((path) => sessions.some((session) => path.includes(session)))
    .flatMap((path) => jsonRows(path, "stop_hook_summary"))
    .filter(
      (row) => row.subtype === "stop_hook_summary" && wanted.has(row.sessionId)
    )
    .flatMap((row) => (row.hookErrors ?? []) as string[])
    .filter((error) => !error.includes(HARNESS_HOOK_RUNNER))
    .map(hookName);
  return [
    "Hook blocks across these sessions (each one cost an extra turn):",
    "  " + describeCounts("Hook denials", denials),
    "  " +
      describeCounts("Stop and SubagentStop blocks", [
        ...harnessStops,
        ...otherStops,
      ]),
    "  Harness blocks come from the hook log; other plugins' Stop blocks come from transcripts, so a session whose transcript is gone shows none.",
  ].join("\n");
}
