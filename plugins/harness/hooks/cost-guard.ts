import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  addContext,
  stopSession,
  type HookEvent,
  type HookResult,
} from "./types.ts";
import { normalizeUsage, type Rates } from "./usage-metrics.ts";
import { price, reportPricing } from "./usage-pricing.ts";

export type SessionCostState = {
  errorStreak: number;
  lastUsd: number;
  authoritativeUsd: number | null;
  authoritativeAt: number;
  hasWarnedSession: boolean;
  hasWarnedDaily: boolean;
};

type DailySpendRecord = {
  sessions: Record<string, number>;
};

const AUTHORITATIVE_MAX_AGE_MS = 120_000;

const TIER_FALLBACK_RATES: Record<string, Rates> = {
  opus: { input: 5, cacheWrite: 6.25, cacheRead: 0.5, output: 25 },
  sonnet: { input: 3, cacheWrite: 3.75, cacheRead: 0.3, output: 15 },
  haiku: { input: 1, cacheWrite: 1.25, cacheRead: 0.1, output: 5 },
};

function sanitizeSessionKey(sessionId: string): string {
  const cleaned = sessionId.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  return cleaned || "default";
}

export function resolveCostGuardDirectory(): string {
  if (process.env.CLAUDE_KIT_COST_GUARD_DIR) {
    return process.env.CLAUDE_KIT_COST_GUARD_DIR;
  }
  return join(process.env.HOME ?? homedir(), ".cache/guards/cost-guard");
}

function readEnvNumber(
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

function isCostGuardDisabled(): boolean {
  return (
    process.env.CLAUDE_KIT_COST_GUARD === "0" ||
    process.env.CC_GOV_BYPASS === "1"
  );
}

function todayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function defaultSessionState(): SessionCostState {
  return {
    errorStreak: 0,
    lastUsd: 0,
    authoritativeUsd: null,
    authoritativeAt: 0,
    hasWarnedSession: false,
    hasWarnedDaily: false,
  };
}

function sessionStatePath(sessionId: string, stateDirectory: string): string {
  return join(stateDirectory, `session-${sanitizeSessionKey(sessionId)}.json`);
}

function dailySpendPath(dayKey: string, stateDirectory: string): string {
  return join(stateDirectory, `daily-${dayKey}.json`);
}

export function readSessionCostState(
  sessionId: string,
  stateDirectory = resolveCostGuardDirectory()
): SessionCostState {
  const path = sessionStatePath(sessionId, stateDirectory);
  if (!existsSync(path)) return defaultSessionState();
  try {
    const parsed = JSON.parse(
      readFileSync(path, "utf8")
    ) as Partial<SessionCostState>;
    return {
      errorStreak: Number(parsed.errorStreak ?? 0),
      lastUsd: Number(parsed.lastUsd ?? 0),
      authoritativeUsd:
        typeof parsed.authoritativeUsd === "number"
          ? parsed.authoritativeUsd
          : null,
      authoritativeAt: Number(parsed.authoritativeAt ?? 0),
      hasWarnedSession: Boolean(parsed.hasWarnedSession),
      hasWarnedDaily: Boolean(parsed.hasWarnedDaily),
    };
  } catch {
    return defaultSessionState();
  }
}

function writeSessionCostState(
  sessionId: string,
  state: SessionCostState,
  stateDirectory = resolveCostGuardDirectory()
): void {
  mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  writeFileSync(
    sessionStatePath(sessionId, stateDirectory),
    JSON.stringify(state),
    { mode: 0o600 }
  );
}

function readDailySpendRecord(
  dayKey: string,
  stateDirectory: string
): DailySpendRecord {
  const path = dailySpendPath(dayKey, stateDirectory);
  if (!existsSync(path)) return { sessions: {} };
  try {
    const parsed = JSON.parse(
      readFileSync(path, "utf8")
    ) as Partial<DailySpendRecord>;
    return {
      sessions:
        parsed.sessions && typeof parsed.sessions === "object"
          ? parsed.sessions
          : {},
    };
  } catch {
    return { sessions: {} };
  }
}

function sumDailySpend(record: DailySpendRecord): number {
  return Object.values(record.sessions).reduce(
    (sum, amount) => sum + (Number.isFinite(amount) ? amount : 0),
    0
  );
}

function recordDailySpend(
  sessionId: string,
  sessionUsd: number,
  stateDirectory: string,
  nowMs: number
): number {
  const dayKey = todayKey(nowMs);
  const record = readDailySpendRecord(dayKey, stateDirectory);
  const previousUsd = record.sessions[sessionId] ?? 0;
  record.sessions[sessionId] = Math.max(previousUsd, sessionUsd);
  mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  writeFileSync(
    dailySpendPath(dayKey, stateDirectory),
    JSON.stringify(record),
    {
      mode: 0o600,
    }
  );
  return sumDailySpend(record);
}

export function recordAuthoritativeCost(
  sessionId: string,
  totalUsd: number,
  stateDirectory = resolveCostGuardDirectory(),
  nowMs = Date.now()
): void {
  if (!sessionId || !Number.isFinite(totalUsd) || totalUsd < 0) return;
  const state = readSessionCostState(sessionId, stateDirectory);
  state.authoritativeUsd = totalUsd;
  state.authoritativeAt = nowMs;
  state.lastUsd = Math.max(state.lastUsd, totalUsd);
  writeSessionCostState(sessionId, state, stateDirectory);
  recordDailySpend(sessionId, totalUsd, stateDirectory, nowMs);
}

function classifyFallbackTier(modelId: string): Rates {
  const lowered = modelId.toLowerCase();
  if (lowered.includes("haiku")) return TIER_FALLBACK_RATES.haiku!;
  if (lowered.includes("sonnet")) return TIER_FALLBACK_RATES.sonnet!;
  return TIER_FALLBACK_RATES.opus!;
}

function loadConfiguredRates(): Record<string, Rates> {
  const raw = process.env.TOKEN_LEDGER_PRICING;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, Rates>)
      : {};
  } catch {
    return {};
  }
}

function priceSingleUsage(
  modelId: string,
  rawUsage: Record<string, unknown>,
  pricingRates: Record<string, Rates>
): number {
  const normalized = normalizeUsage({ model: modelId, usage: rawUsage });
  normalized.resolvedModel = modelId;
  const matched = price(normalized, pricingRates);
  const cacheCreation = rawUsage.cache_creation as
    Record<string, unknown> | undefined;
  const hasOneHourWrite =
    cacheCreation && Number(cacheCreation.ephemeral_1h_input_tokens ?? 0) > 0;
  if (matched !== undefined && !hasOneHourWrite) return matched;

  const fallback = classifyFallbackTier(modelId);
  const inputTokens = Number(rawUsage.input_tokens ?? 0);
  const outputTokens = Number(rawUsage.output_tokens ?? 0);
  const cacheReadTokens = Number(rawUsage.cache_read_input_tokens ?? 0);
  const fiveMinWrite = Number(
    cacheCreation?.ephemeral_5m_input_tokens ??
      (hasOneHourWrite ? 0 : (rawUsage.cache_creation_input_tokens ?? 0))
  );
  const oneHourWrite = Number(cacheCreation?.ephemeral_1h_input_tokens ?? 0);
  return (
    (inputTokens * fallback.input +
      outputTokens * fallback.output +
      fiveMinWrite * fallback.cacheWrite +
      oneHourWrite * (fallback.input * 2) +
      cacheReadTokens * fallback.cacheRead) /
    1_000_000
  );
}

export function computeTranscriptUsd(
  transcriptPath: string,
  configuredRates = loadConfiguredRates()
): number {
  if (!transcriptPath || !existsSync(transcriptPath)) return 0;
  let content: string;
  try {
    content = readFileSync(transcriptPath, "utf8");
  } catch {
    return 0;
  }

  const recordsByKey = new Map<
    string,
    { modelId: string; usage: Record<string, unknown> }
  >();
  const anonymousRecords: Array<{
    modelId: string;
    usage: Record<string, unknown>;
  }> = [];

  for (const rawLine of content.split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    let entry: Record<string, unknown>;
    try {
      entry = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      continue;
    }
    const message =
      entry.message && typeof entry.message === "object"
        ? (entry.message as Record<string, unknown>)
        : entry;
    const usage = message.usage;
    if (!usage || typeof usage !== "object") continue;
    const modelId = String(message.model ?? entry.model ?? "opus");
    if (modelId === "<synthetic>") continue;
    const dedupKey = message.id ?? entry.requestId ?? entry.uuid;
    const record = {
      modelId,
      usage: usage as Record<string, unknown>,
    };
    if (dedupKey) {
      recordsByKey.set(String(dedupKey), record);
    } else {
      anonymousRecords.push(record);
    }
  }

  const pricing = reportPricing(configuredRates).rates;
  let totalUsd = 0;
  for (const record of [...recordsByKey.values(), ...anonymousRecords]) {
    totalUsd += priceSingleUsage(record.modelId, record.usage, pricing);
  }
  return totalUsd;
}

export function isToolError(event: HookEvent): boolean {
  const response = event.tool_response;
  if (response && typeof response === "object") {
    const typed = response as Record<string, unknown>;
    if (typed.is_error === true) return true;
    if (
      (typed.exitCode !== undefined &&
        typed.exitCode !== null &&
        typed.exitCode !== 0) ||
      (typed.exit_code !== undefined &&
        typed.exit_code !== null &&
        typed.exit_code !== 0)
    ) {
      return true;
    }
  }
  return (event as Record<string, unknown>).is_error === true;
}

function readCostLimits() {
  return {
    sessionWarnUsd: readEnvNumber(
      "CLAUDE_KIT_SESSION_WARN_USD",
      "CC_GOV_SESSION_WARN_USD",
      3.0
    ),
    sessionHardCapUsd: readEnvNumber(
      "CLAUDE_KIT_SESSION_HARD_CAP_USD",
      "CC_GOV_SESSION_HARD_CAP_USD",
      8.0
    ),
    dailyWarnUsd: readEnvNumber("CLAUDE_KIT_DAILY_WARN_USD", undefined, 20.0),
    dailyHardCapUsd: readEnvNumber(
      "CLAUDE_KIT_DAILY_HARD_CAP_USD",
      undefined,
      50.0
    ),
    maxConsecutiveErrors: readEnvNumber(
      "CLAUDE_KIT_MAX_TOOL_ERRORS",
      undefined,
      5
    ),
  };
}

function resolveFreshSessionUsd(
  state: SessionCostState,
  event: HookEvent,
  shouldUseCachedFallback: boolean,
  nowMs: number
): number | null {
  if (
    state.authoritativeUsd !== null &&
    nowMs - state.authoritativeAt <= AUTHORITATIVE_MAX_AGE_MS
  ) {
    return state.authoritativeUsd;
  }
  if (event.transcript_path) {
    return computeTranscriptUsd(event.transcript_path);
  }
  if (shouldUseCachedFallback && state.lastUsd > 0) {
    return state.lastUsd;
  }
  return null;
}

function evaluateSpendLimits(
  sessionId: string,
  state: SessionCostState,
  sessionUsd: number,
  dailyUsd: number,
  shouldEmitWarnings: boolean,
  stateDirectory: string,
  hookEventName: string
): HookResult {
  const limits = readCostLimits();
  if (limits.sessionHardCapUsd > 0 && sessionUsd >= limits.sessionHardCapUsd) {
    return stopSession(
      `[harness:cost-guard] SESSION CAP REACHED: $${sessionUsd.toFixed(2)} / $${limits.sessionHardCapUsd.toFixed(2)}. Run /handoff + /clear, or raise CLAUDE_KIT_SESSION_HARD_CAP_USD / set CLAUDE_KIT_COST_GUARD=0.`
    );
  }
  if (limits.dailyHardCapUsd > 0 && dailyUsd >= limits.dailyHardCapUsd) {
    return stopSession(
      `[harness:cost-guard] DAILY CAP REACHED: $${dailyUsd.toFixed(2)} / $${limits.dailyHardCapUsd.toFixed(2)}. Raise CLAUDE_KIT_DAILY_HARD_CAP_USD or set CLAUDE_KIT_COST_GUARD=0 to override.`
    );
  }
  if (!shouldEmitWarnings) return null;

  if (
    limits.sessionWarnUsd > 0 &&
    sessionUsd >= limits.sessionWarnUsd &&
    !state.hasWarnedSession
  ) {
    state.hasWarnedSession = true;
    writeSessionCostState(sessionId, state, stateDirectory);
    return addContext(
      `[harness:cost-guard] Budget notice: session $${sessionUsd.toFixed(2)} / $${limits.sessionHardCapUsd.toFixed(2)} (today: $${dailyUsd.toFixed(2)}). Wrap up or run /handoff + /clear soon.`,
      hookEventName
    );
  }
  if (
    limits.dailyWarnUsd > 0 &&
    dailyUsd >= limits.dailyWarnUsd &&
    !state.hasWarnedDaily
  ) {
    state.hasWarnedDaily = true;
    writeSessionCostState(sessionId, state, stateDirectory);
    return addContext(
      `[harness:cost-guard] Daily budget notice: $${dailyUsd.toFixed(2)} / $${limits.dailyHardCapUsd.toFixed(2)} today.`,
      hookEventName
    );
  }
  return null;
}

export function decideCostGuardPre(
  event: HookEvent,
  nowMs = Date.now()
): HookResult {
  if (isCostGuardDisabled()) return null;
  const sessionId =
    event.session_id ?? process.env.CLAUDE_SESSION_ID ?? "default";
  const stateDirectory = resolveCostGuardDirectory();
  const state = readSessionCostState(sessionId, stateDirectory);
  const limits = readCostLimits();

  if (
    limits.maxConsecutiveErrors > 0 &&
    state.errorStreak >= limits.maxConsecutiveErrors
  ) {
    return stopSession(
      `[harness:cost-guard] CIRCUIT BREAKER: ${state.errorStreak} consecutive failing tool calls. Stopping to avoid burning tokens in a retry loop. Inspect the root cause or set CLAUDE_KIT_COST_GUARD=0.`
    );
  }

  const sessionUsd = resolveFreshSessionUsd(state, event, true, nowMs);
  if (sessionUsd === null) return null;
  const dailyUsd = Math.max(
    sumDailySpend(readDailySpendRecord(todayKey(nowMs), stateDirectory)),
    sessionUsd
  );
  return evaluateSpendLimits(
    sessionId,
    state,
    sessionUsd,
    dailyUsd,
    false,
    stateDirectory,
    "PreToolUse"
  );
}

function decideAfterTool(
  event: HookEvent,
  isForcedFailure: boolean,
  hookEventName: string,
  nowMs = Date.now()
): HookResult {
  if (isCostGuardDisabled()) return null;
  const sessionId =
    event.session_id ?? process.env.CLAUDE_SESSION_ID ?? "default";
  const stateDirectory = resolveCostGuardDirectory();
  const state = readSessionCostState(sessionId, stateDirectory);
  const limits = readCostLimits();

  const isFailed = isForcedFailure || isToolError(event);
  state.errorStreak = isFailed ? state.errorStreak + 1 : 0;

  const sessionUsd = resolveFreshSessionUsd(state, event, false, nowMs);
  if (sessionUsd !== null) {
    state.lastUsd = Math.max(state.lastUsd, sessionUsd);
  }
  writeSessionCostState(sessionId, state, stateDirectory);

  if (
    limits.maxConsecutiveErrors > 0 &&
    state.errorStreak >= limits.maxConsecutiveErrors
  ) {
    return stopSession(
      `[harness:cost-guard] CIRCUIT BREAKER: ${state.errorStreak} consecutive failing tool calls. Stopping to avoid burning tokens in a retry loop. Inspect the root cause or set CLAUDE_KIT_COST_GUARD=0.`
    );
  }

  if (sessionUsd === null) return null;
  const dailyUsd = recordDailySpend(
    sessionId,
    sessionUsd,
    stateDirectory,
    nowMs
  );
  return evaluateSpendLimits(
    sessionId,
    state,
    sessionUsd,
    dailyUsd,
    true,
    stateDirectory,
    hookEventName
  );
}

export function decideCostGuardPost(
  event: HookEvent,
  nowMs = Date.now()
): HookResult {
  return decideAfterTool(event, false, "PostToolUse", nowMs);
}

export function decideCostGuardFailure(
  event: HookEvent,
  nowMs = Date.now()
): HookResult {
  return decideAfterTool(event, true, "PostToolUseFailure", nowMs);
}
