import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSessionCostState } from "./cost-guard.ts";
import { buildProgressBar, renderStatusLine } from "./status-line.ts";

let sandboxDirectory = "";
const savedEnv: Record<string, string | undefined> = {};

const WATCHED_ENV = [
  "CLAUDE_KIT_COST_GUARD_DIR",
  "CLAUDE_KIT_SESSION_WARN_USD",
  "CLAUDE_KIT_SESSION_HARD_CAP_USD",
  "CLAUDE_CODE_SUBAGENT_MODEL",
];

beforeEach(() => {
  sandboxDirectory = mkdtempSync(join(tmpdir(), "status-line-"));
  for (const key of WATCHED_ENV) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  process.env.CLAUDE_KIT_COST_GUARD_DIR = sandboxDirectory;
});

afterEach(() => {
  for (const key of WATCHED_ENV) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(sandboxDirectory, { recursive: true, force: true });
});

test("buildProgressBar clamps percentage and fills ten blocks", () => {
  expect(buildProgressBar(0)).toBe("░░░░░░░░░░");
  expect(buildProgressBar(50)).toBe("█████░░░░░");
  expect(buildProgressBar(120)).toBe("██████████");
});

test("renderStatusLine formats nudges, subagent label, and persists authoritative cost", () => {
  process.env.CLAUDE_KIT_SESSION_HARD_CAP_USD = "6.00";
  process.env.CLAUDE_CODE_SUBAGENT_MODEL = "haiku";

  const warningLine = renderStatusLine({
    session_id: "session-sl",
    model: { display_name: "Opus 4.6" },
    effort: { level: "medium" },
    cost: { total_cost_usd: 1.45 },
    context_window: { used_percentage: 60 },
  });
  expect(warningLine).toContain("Opus 4.6 · medium");
  expect(warningLine).toContain("$1.45/$6.00");
  expect(warningLine).toContain("60%");
  expect(warningLine).toContain("[compact soon]");
  expect(warningLine).toContain("sub:haiku");

  const stored = readSessionCostState("session-sl", sandboxDirectory);
  expect(stored.authoritativeUsd).toBe(1.45);

  const criticalLine = renderStatusLine({
    session_id: "session-sl",
    model: { display_name: "Opus 4.6" },
    effort: { level: "medium" },
    cost: { total_cost_usd: 6.1 },
    context_window: { used_percentage: 75 },
  });
  expect(criticalLine).toContain("[/handoff + /clear]");
});
