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

function shouldShowCost(): boolean {
  const setting = process.env.CLAUDE_KIT_STATUS_LINE_COST;
  if (setting === "0") return false;
  if (setting === "1") return true;

  const baseUrl = process.env.ANTHROPIC_BASE_URL;
  const endpoint = baseUrl ? URL.parse(baseUrl) : null;
  if (endpoint?.protocol !== "http:" && endpoint?.protocol !== "https:") {
    return true;
  }

  const host = endpoint.hostname.replace(/\.$/, "");
  return !(
    host === "localhost" ||
    host.endsWith(".localhost") ||
    /^127(?:\.\d+){3}$/.test(host) ||
    host === "[::1]" ||
    /^\[::ffff:7f[0-9a-f]{2}:[0-9a-f]+\]$/.test(host)
  );
}

function renderCostSegment(event: StatusLineEvent, nowMs: number): string {
  if (!shouldShowCost()) return "";

  const totalCost = Number(event.cost?.total_cost_usd ?? 0);
  const sessionId = event.session_id || process.env.CLAUDE_SESSION_ID;

  if (sessionId && event.cost && Number.isFinite(totalCost)) {
    recordAuthoritativeCost(sessionId, totalCost, undefined, nowMs);
  }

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
  const costColor =
    hardCap > 0 && totalCost >= hardCap
      ? `${ANSI_BOLD}${ANSI_RED}`
      : warnCap > 0 && totalCost >= warnCap
        ? ANSI_YELLOW
        : ANSI_GREEN;
  const capLabel = hardCap > 0 ? `/$${hardCap.toFixed(2)}` : "";
  return `${costColor}$${totalCost.toFixed(2)}${capLabel}${ANSI_RESET} `;
}

export function renderStatusLine(
  event: StatusLineEvent,
  nowMs = Date.now()
): string {
  const modelName = event.model?.display_name || event.model?.id || "Claude";
  const effort =
    event.effort?.level || process.env.CLAUDE_CODE_EFFORT_LEVEL || "medium";
  const usedPct = Number(event.context_window?.used_percentage ?? 0);
  const warnPct = readNumberEnv("CLAUDE_KIT_CONTEXT_WARN_PCT", undefined, 55);
  const critPct = readNumberEnv("CLAUDE_KIT_CONTEXT_CRIT_PCT", undefined, 70);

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

  return (
    `${ANSI_CYAN}[${modelName} · ${effort}]${ANSI_RESET} ` +
    renderCostSegment(event, nowMs) +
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
