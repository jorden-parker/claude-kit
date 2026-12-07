import { recordAuthoritativeCost } from "./cost-guard.ts";

export type StatusLineEvent = {
  session_id?: string;
  model?: { display_name?: string; id?: string };
  effort?: { level?: string };
  cost?: { total_cost_usd?: number };
  context_window?: { used_percentage?: number };
};

const ANSI_RESET = "\x1b[0m";
const ANSI_DIM = "\x1b[2m";
const ANSI_GREEN = "\x1b[32m";
const ANSI_YELLOW = "\x1b[33m";
const ANSI_RED = "\x1b[31m";
const ANSI_CYAN = "\x1b[36m";
const ANSI_BOLD = "\x1b[1m";

function readNumberEnv(
  primaryName: string,
  fallbackName: string | undefined,
  defaultValue: number
): number {
  const raw =
    process.env[primaryName] ??
    (fallbackName ? process.env[fallbackName] : undefined);
  if (raw === undefined || raw === "") return defaultValue;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export function buildProgressBar(percentage: number, width = 10): string {
  const clamped = Math.max(0, Math.min(100, percentage));
  const filled = Math.round((clamped / 100) * width);
  return "█".repeat(filled) + "░".repeat(width - filled);
}

export function renderStatusLine(
  event: StatusLineEvent,
  nowMs = Date.now()
): string {
  const modelName = event.model?.display_name || event.model?.id || "Claude";
  const effort =
    event.effort?.level || process.env.CLAUDE_CODE_EFFORT_LEVEL || "medium";
  const totalCost = Number(event.cost?.total_cost_usd ?? 0);
  const sessionId = event.session_id || process.env.CLAUDE_SESSION_ID;

  if (sessionId && event.cost && Number.isFinite(totalCost)) {
    recordAuthoritativeCost(sessionId, totalCost, undefined, nowMs);
  }

  const usedPct = Number(event.context_window?.used_percentage ?? 0);
  const hardCap = readNumberEnv(
    "CLAUDE_KIT_SESSION_HARD_CAP_USD",
    "CC_GOV_SESSION_HARD_CAP_USD",
    8.0
  );
  const warnCap = readNumberEnv(
    "CLAUDE_KIT_SESSION_WARN_USD",
    "CC_GOV_SESSION_WARN_USD",
    3.0
  );
  const warnPct = readNumberEnv("CLAUDE_KIT_CONTEXT_WARN_PCT", undefined, 55);
  const critPct = readNumberEnv("CLAUDE_KIT_CONTEXT_CRIT_PCT", undefined, 70);

  const costColor =
    hardCap > 0 && totalCost >= hardCap
      ? `${ANSI_BOLD}${ANSI_RED}`
      : warnCap > 0 && totalCost >= warnCap
        ? ANSI_YELLOW
        : ANSI_GREEN;

  let contextColor = ANSI_GREEN;
  let contextNudge = "";
  if (usedPct >= critPct) {
    contextColor = `${ANSI_BOLD}${ANSI_RED}`;
    contextNudge = ` ${ANSI_BOLD}${ANSI_RED}[/handoff + /clear]${ANSI_RESET}`;
  } else if (usedPct >= warnPct) {
    contextColor = ANSI_YELLOW;
    contextNudge = ` ${ANSI_YELLOW}[compact soon]${ANSI_RESET}`;
  }

  const subagentLabel =
    process.env.CLAUDE_CODE_SUBAGENT_MODEL ||
    process.env.CC_GOV_SUBAGENT_LABEL ||
    "";
  const subagentSegment = subagentLabel
    ? ` ${ANSI_DIM}| sub:${subagentLabel}${ANSI_RESET}`
    : "";

  const capLabel = hardCap > 0 ? `/$${hardCap.toFixed(2)}` : "";
  return (
    `${ANSI_CYAN}[${modelName} · ${effort}]${ANSI_RESET} ` +
    `${costColor}$${totalCost.toFixed(2)}${capLabel}${ANSI_RESET} ` +
    `${ANSI_DIM}|${ANSI_RESET} ` +
    `${contextColor}Ctx ${Math.round(usedPct)}% ${buildProgressBar(usedPct)}${ANSI_RESET}` +
    `${contextNudge}${subagentSegment}`
  );
}

export async function runStatusLineFromStdin(): Promise<number> {
  const raw = (await Bun.stdin.text()).trim();
  let event: StatusLineEvent = {};
  if (raw) {
    try {
      event = JSON.parse(raw) as StatusLineEvent;
    } catch {
      event = {};
    }
  }
  console.log(renderStatusLine(event));
  return 0;
}
