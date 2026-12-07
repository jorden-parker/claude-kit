import type { EngineInterface, Register } from "claude-code";
import { mergeGrants } from "./hook-bypass.ts";
import {
  isRepositoryAgent,
  parseSavedModels,
  resolveSpawn,
} from "./repository-agents.ts";

const TOOL_NAME = "request_hook_bypass";
const QUALIFIED_TOOL_NAME = `mcp__harness__${TOOL_NAME}`;
const MAX_FILES = 20;
const MAX_REASON_LENGTH = 200;
const SECONDS_PER_MILLISECOND = 1000;
const TOOL_DESCRIPTION =
  "Ask the user to let specific files skip the TDD, no-comments and naming checks for 15 minutes. Use only for files those checks do not fit, such as seed data, fixtures or configuration files. The user sees the files and the reason and approves or denies.";
const TOOL_SCHEMA = {
  type: "object",
  properties: {
    files: {
      type: "array",
      items: { type: "string" },
      minItems: 1,
      maxItems: MAX_FILES,
      description: "Absolute file paths",
    },
    reason: { type: "string", maxLength: MAX_REASON_LENGTH },
  },
  required: ["files", "reason"],
};

export const DEFERRED_BUILTIN_TOOLS = new Set([
  "NotebookEdit",
  "CronCreate",
  "CronDelete",
  "CronList",
  "EnterPlanMode",
  "ExitPlanMode",
  "EnterWorktree",
  "ExitWorktree",
  "Monitor",
  "ListMcpResourcesTool",
  "ReadMcpResourceTool",
  "ReadMcpResourceDirTool",
  "WebFetch",
  "WebSearch",
]);

const localClock = (epochSeconds: number) => {
  const moment = new Date(epochSeconds * SECONDS_PER_MILLISECOND);
  const hours = String(moment.getHours()).padStart(2, "0");
  const minutes = String(moment.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
};

const SAVED_MODELS_FILE = ".claude/agent-models.json";
const OLLAMA_MODELS_FILE = ".claude/agent-models-ollama.json";

async function localOllamaOrigin(
  engine: EngineInterface
): Promise<string | undefined> {
  const [baseURL, ...providerFlags] = await Promise.all([
    engine.env.get("ANTHROPIC_BASE_URL"),
    engine.env.get("CLAUDE_CODE_USE_BEDROCK"),
    engine.env.get("CLAUDE_CODE_USE_VERTEX"),
    engine.env.get("CLAUDE_CODE_USE_FOUNDRY"),
  ]);
  if (
    !baseURL ||
    !URL.canParse(baseURL) ||
    providerFlags.some((flag) =>
      ["1", "true"].includes(flag?.toLowerCase() ?? "")
    )
  )
    return;
  const { protocol, hostname, port, origin } = new URL(baseURL);
  if (
    protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(hostname) &&
    port === "11434"
  )
    return origin;
}

async function isInstalledLocalModel(
  engine: EngineInterface,
  origin: string,
  model: string
): Promise<boolean> {
  try {
    const response = await engine.http.fetch(`${origin}/api/tags`);
    if (response.status !== 200) return false;
    const catalog = JSON.parse(response.text);
    const tag = model.slice(model.lastIndexOf("/") + 1).includes(":")
      ? model
      : `${model}:latest`;
    return catalog.models.some(
      (entry: { name: string; remote_host?: string; remote_model?: string }) =>
        (entry.name === model || entry.name === tag) &&
        !entry.remote_host &&
        !entry.remote_model &&
        !/[:-]cloud$/.test(entry.name)
    );
  } catch {
    return false;
  }
}

export const register: Register = (subscribe) => {
  subscribe("tool.describe", async (_engine, event, next) => {
    const described = await next(event);
    if (!DEFERRED_BUILTIN_TOOLS.has(event.tool)) return described;
    return { ...described, isDeferred: true };
  });

  subscribe("agent.offer", async (_engine, event, next) => {
    if (!isRepositoryAgent(event.agent)) return { isOffered: false };
    return next(event);
  });

  subscribe("prompt.attachment", { type: "todo_reminder" }, () => ({
    text: null,
  }));

  subscribe("agent.spawn", async (engine, event, next) => {
    const ollamaOrigin = await localOllamaOrigin(engine);
    let savedText = "";
    try {
      const home = await engine.env.get("HOME");
      const savedModelsFile = ollamaOrigin
        ? OLLAMA_MODELS_FILE
        : SAVED_MODELS_FILE;
      if (home)
        savedText = String(await engine.fs.read(`${home}/${savedModelsFile}`));
    } catch {
      savedText = "";
    }
    const decision = resolveSpawn(
      event.subagentType,
      parseSavedModels(savedText)
    );
    if ("deny" in decision) return { deny: decision.deny };
    if (ollamaOrigin) {
      const model = decision.model ?? event.model;
      if (
        !model ||
        !(await isInstalledLocalModel(engine, ollamaOrigin, model))
      ) {
        return {
          deny: `No installed local Ollama model verified for ${event.subagentType}. Choose one with claude-kit agent-models -ollama.`,
        };
      }
    }
    return next(decision.model ? { ...event, model: decision.model } : event);
  });

  subscribe("turn.step", async function* (engine, event, next) {
    const ollamaOrigin = await localOllamaOrigin(engine);
    if (
      !ollamaOrigin ||
      (await isInstalledLocalModel(engine, ollamaOrigin, event.model))
    )
      return yield* next(event);
    return {
      turnId: event.turnId,
      index: event.index,
      answer: `Local-only Ollama session blocked ${event.model}: it could not be verified as installed locally.`,
      toolUses: [],
      stopReason: null,
      usage: null,
    };
  });

  subscribe("session.start", async (engine, event, next) => {
    await engine.tool.register({
      name: TOOL_NAME,
      description: TOOL_DESCRIPTION,
      inputSchema: TOOL_SCHEMA,
      isDeferred: true,
    });
    return next(event);
  });

  subscribe("tool.call", async (engine, event, next) => {
    if (event.tool !== (QUALIFIED_TOOL_NAME as string)) return next(event);
    const toolInput = event as unknown as Record<string, unknown>;
    const files = toolInput.files as string[];
    try {
      const home = await engine.env.get("HOME");
      if (!home)
        throw new Error("Hook bypass needs HOME to find the grants file.");
      const grantsFile = `${home}/.claude/hook-bypass/grants.tsv`;
      const existingText = (await engine.fs.exists(grantsFile))
        ? String(await engine.fs.read(grantsFile))
        : "";
      const { expiry, text } = mergeGrants(
        existingText,
        files,
        Math.floor(Date.now() / SECONDS_PER_MILLISECOND)
      );
      await engine.fs.write(grantsFile, text);
      return {
        result: `Granted until ${localClock(expiry)}: ${files.join(", ")}`,
      };
    } catch (error) {
      if (error instanceof Error) return { deny: error.message };
      throw error;
    }
  });
};
