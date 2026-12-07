import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSessionCostState } from "./cost-guard.ts";
import { buildProgressBar, renderStatusLine } from "./status-line.ts";

let sandboxDirectory = "";
const savedEnv: Record<string, string | undefined> = {};

const WATCHED_ENV = [
  "ANTHROPIC_BASE_URL",
  "CLAUDE_KIT_COST_GUARD_DIR",
  "CLAUDE_KIT_STATUS_LINE_COST",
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

test.each([
  "http://127.0.0.1:11434",
  "http://localhost:8435/v1",
  "http://127.0.0.2:1234",
  "http://[::1]:8080",
  "http://[::ffff:127.0.0.1]:8080",
  "http://inference.localhost",
])("omits pricing but keeps model and context for %s", (baseAddress) => {
  process.env.ANTHROPIC_BASE_URL = baseAddress;

  const line = renderStatusLine({
    model: { display_name: "Local model" },
    effort: { level: "low" },
    cost: { total_cost_usd: 1.45 },
    context_window: { used_percentage: 60 },
  });

  expect(line).not.toContain("$");
  expect(line).toContain("Local model · low");
  expect(line).toContain("Ctx 60%");
  expect(line).toContain("[compact soon]");
});

test.each([
  ["http://localhost:1234", undefined],
  ["http://inference.local:8080", "0"],
])(
  "does not record reported spend for %s when pricing is hidden",
  (baseAddress, setting) => {
    process.env.ANTHROPIC_BASE_URL = baseAddress;
    if (setting !== undefined)
      process.env.CLAUDE_KIT_STATUS_LINE_COST = setting;

    const line = renderStatusLine({
      session_id: "local-session",
      cost: { total_cost_usd: 1.45 },
    });

    expect(line).not.toContain("$");
    const stored = readSessionCostState("local-session", sandboxDirectory);
    expect(stored.authoritativeUsd).toBeNull();
  }
);

test.each([
  ["https://localhost.example.com:11434", undefined],
  ["http://localhost:1234", "1"],
])(
  "shows and records pricing for %s when pricing is enabled",
  (baseAddress, setting) => {
    process.env.ANTHROPIC_BASE_URL = baseAddress;
    if (setting !== undefined)
      process.env.CLAUDE_KIT_STATUS_LINE_COST = setting;
    process.env.CLAUDE_KIT_SESSION_HARD_CAP_USD = "8";

    const line = renderStatusLine({
      session_id: "priced-session",
      cost: { total_cost_usd: 1.45 },
    });

    expect(line).toContain("$1.45/$8.00");
    expect(
      readSessionCostState("priced-session", sandboxDirectory).authoritativeUsd
    ).toBe(1.45);
  }
);
