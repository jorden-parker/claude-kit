import type { Register } from "claude-code";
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
    let savedText = "";
    try {
      const home = await engine.env.get("HOME");
      if (home)
        savedText = String(
          await engine.fs.read(`${home}/${SAVED_MODELS_FILE}`)
        );
    } catch {
      savedText = "";
    }
    const decision = resolveSpawn(
      event.subagentType,
      parseSavedModels(savedText)
    );
    if ("deny" in decision) return { deny: decision.deny };
    return next(decision.model ? { ...event, model: decision.model } : event);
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
